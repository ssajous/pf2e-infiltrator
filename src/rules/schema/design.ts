// Zod 4 describes the design once: the TypeScript types (`z.infer`), the validation (`parseDesign`) and the published
// JSON Schema (`z.toJSONSchema`) all come from the schemas in this directory, the recursive condition included.
import { z } from 'zod';
import { DESIGN_SCHEMA_VERSION } from '../migrations';
import { awarenessSchema } from './awareness';
import {
    countSchema,
    flagValueShape,
    idSchema,
    nameSchema,
    outcomeTextSchema,
    positiveCountSchema,
    textSchema,
} from './common';
import { complicationSchema } from './complications';
import { libraryEdgePointSchema } from './edge-points';
import { objectiveSchema } from './objectives';
import { obstacleSchema } from './obstacles';
import { opportunitySchema } from './opportunities';
import { preparationSchema } from './preparation';
import { timerSchema } from './timers';

const clockSchema = z.strictObject({
    enabled: z.boolean().default(true),
    /**
     * Awareness Points added by End round. The core rule is 1 (GM Core pg. 196 to 199, Awareness Points,
     * https://2e.aonprd.com/Rules.aspx?ID=3066).
     */
    amount: z.int().default(1),
    /** From round `fromRound` on, End round adds `amount` instead. */
    changes: z.array(z.strictObject({ fromRound: positiveCountSchema, amount: z.int() })).default([]),
});

const startOptionSchema = z.strictObject({
    id: idSchema,
    label: nameSchema,
    /** Added to the visible pool when the infiltration begins. */
    ap: countSchema.default(0),
    /** Effects cannot reduce the total below this. It combines with the band floor. */
    minimumAp: countSchema.default(0),
    setFlags: z.array(z.strictObject(flagValueShape)).default([]),
    skipObjectives: z.array(idSchema).default([]),
});

/** A named toggle the GM flips and conditions read. */
const flagSchema = z.strictObject({ id: idSchema, label: nameSchema, initial: z.boolean().default(false) });

const designSchema = z.strictObject({
    schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
    /** What one round is in the fiction, for example "10 minutes". */
    round: textSchema,
    clock: clockSchema.prefault({}),
    startOptions: z.array(startOptionSchema).default([]),
    flags: z.array(flagSchema).default([]),
    awareness: awarenessSchema,
    success: outcomeTextSchema.prefault({}),
    objectives: z.array(objectiveSchema).default([]),
    obstacles: z.array(obstacleSchema).default([]),
    complications: z.array(complicationSchema).default([]),
    opportunities: z.array(opportunitySchema).default([]),
    timers: z.array(timerSchema).default([]),
    edgeLibrary: z.array(libraryEdgePointSchema).default([]),
    preparation: preparationSchema.prefault({}),
    /** Player text that replaces the built-in "How Infiltration Works" card. */
    howItWorks: textSchema,
});

/** A design with every default filled in. */
export type Design = z.infer<typeof designSchema>;
/** A design as an author writes it, with defaulted fields optional. */
export type DesignInput = z.input<typeof designSchema>;

type Issue = z.core.$ZodIssue;

/**
 * Where a design is wrong: the path to the value, the validator's code for the problem, and that problem's data. For
 * a value that fits none of the shapes it may take, `data.branches` holds each shape's errors, with paths from that
 * value.
 */
export interface DesignError {
    path: PropertyKey[];
    code: string;
    data: Record<string, unknown>;
}

export type ParsedDesign = { ok: true; design: Design } | { ok: false; errors: DesignError[] };

// Rules code hands back codes and data, and the Foundry layer decides how to word them, so the validator's English
// wording is left out, along with the offending input.
const ISSUE_FIELDS_LEFT_OUT = new Set(['path', 'code', 'message', 'note', 'input', 'errors']);

function toDesignError(issue: Issue): DesignError {
    const data = Object.fromEntries(Object.entries(issue).filter(([field]) => !ISSUE_FIELDS_LEFT_OUT.has(field)));
    if ('errors' in issue) data.branches = issue.errors.map((branch) => branch.map(toDesignError));
    return { path: issue.path, code: issue.code, data };
}

/** Validates a design of the current schema version. Run `migrateDesign` first on stored or imported data. */
export function parseDesign(raw: unknown): ParsedDesign {
    const parsed = designSchema.safeParse(raw);
    return parsed.success
        ? { ok: true, design: parsed.data }
        : { ok: false, errors: parsed.error.issues.map(toDesignError) };
}

/** The JSON Schema of a design as an author writes it. */
export function designJsonSchema(): Record<string, unknown> {
    return z.toJSONSchema(designSchema, { io: 'input' });
}
