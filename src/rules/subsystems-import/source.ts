// The export file of PF2e Subsystems 0.8.10, as far as the converter reads it. `SystemExport.export` writes
// `{ influence, chase, research, infiltration }`, each a map from event id to the event's `toObject()`, so an
// infiltration event arrives whole, live progress included. Its shape is the `Infiltration` data model (with
// `Preparations`, `degreeOfSuccessFields` and `resultsField`). Every field the model may leave empty is optional
// here, and fields the converter does not read pass through untouched.
import { z } from 'zod';
import { DC_ADJUSTMENTS, type DcAdjustment } from '../dc-table';
import { degreeSchema } from '../schema/common';

const text = z
    .string()
    .nullish()
    .transform((value) => value ?? '');
const flag = z
    .boolean()
    .nullish()
    .transform((value) => value ?? false);
const liveNumber = z
    .number()
    .nullish()
    .transform((value) => value ?? 0);
const recordOf = <Item extends z.ZodType>(item: Item) =>
    z
        .record(z.string(), item)
        .nullish()
        .transform((value): Record<string, z.output<Item>> => value ?? {});

/** Where a source element sits among its siblings. Events from before 0.8.1 have none. */
const positioned = { id: z.string().min(1), position: z.number().nullish() };

const DC_ADJUSTMENT_NAMES = Object.keys(DC_ADJUSTMENTS) as [DcAdjustment, ...DcAdjustment[]];

/** `leveledDC`: the level-based DC for the party's level. Otherwise `DC`. */
const difficultySchema = z.looseObject({ leveledDC: z.boolean().nullish(), DC: z.int().nullish() });

const skillSchema = z.looseObject({
    id: z.string().min(1),
    /** A skill slug, `perception`, or with `lore` a Lore slug such as `banking-lore`. With `action`, the statistic. */
    skill: z.string().nullish(),
    action: z.string().nullish(),
    variant: z.string().nullish(),
    lore: flag,
    /** What the module's action button is labelled. */
    label: text,
    difficulty: difficultySchema.nullish(),
});
export type SourceSkill = z.output<typeof skillSchema>;

/** A group of checks. The GM picks one of `dcAdjustments` at the table, which is added to every DC in it. */
const skillCheckSchema = z.looseObject({
    id: z.string().min(1),
    description: text,
    dcAdjustments: z
        .array(z.enum(DC_ADJUSTMENT_NAMES))
        .nullish()
        .transform((value) => value ?? []),
    /** Before 0.7.8 the DC sat on the group, and that version's migration copied it to each skill. */
    difficulty: difficultySchema.nullish(),
    skills: recordOf(skillSchema),
});
export type SourceSkillCheck = z.output<typeof skillCheckSchema>;

const ipSchema = z.looseObject({ current: z.number().nullish(), max: z.int().nullish() }).nullish();

const resultShape = { description: text, awarenessPoints: z.int().nullish(), inUse: flag };
const resultsOf = <Result extends z.ZodType>(result: Result) =>
    z
        .partialRecord(degreeSchema, result)
        .nullish()
        .transform((value) => value ?? {});

const obstacleSchema = z.looseObject({
    ...positioned,
    name: text,
    /** Hidden from players by the GM. */
    hidden: flag,
    img: text,
    individual: flag,
    infiltrationPoints: ipSchema,
    infiltrationPointData: recordOf(z.number().nullish()),
    skillChecks: recordOf(skillCheckSchema),
    description: text,
});
export type SourceObstacle = z.output<typeof obstacleSchema>;

const objectiveSchema = z.looseObject({
    ...positioned,
    name: text,
    hidden: flag,
    obstacles: recordOf(obstacleSchema),
});

const complicationSchema = z.looseObject({
    ...positioned,
    name: text,
    infiltrationPoints: ipSchema,
    /** Free text: the source has no trigger the module could act on. */
    trigger: text,
    skillChecks: recordOf(skillCheckSchema),
    description: text,
    results: resultsOf(z.looseObject(resultShape)),
    resultsOutcome: z.string().nullish(),
});
export type SourceComplication = z.output<typeof complicationSchema>;

const opportunitySchema = z.looseObject({
    ...positioned,
    name: text,
    requirements: text,
    description: text,
});
export type SourceOpportunity = z.output<typeof opportunitySchema>;

/** A plain string in the module: a degree, or blank when the result is not faked (its `Boolean(...)` test). */
const fakeDegreeOfSuccess = z
    .union([degreeSchema, z.literal('')])
    .nullish()
    .transform((value) => value || undefined);

const activitySchema = z.looseObject({
    ...positioned,
    name: text,
    hidden: flag,
    tags: z
        .array(z.string())
        .nullish()
        .transform((value) => value ?? []),
    cost: text,
    requirements: text,
    description: text,
    skillChecks: recordOf(skillCheckSchema),
    results: resultsOf(z.looseObject({ ...resultShape, fakeDegreeOfSuccess, nrOutcomes: liveNumber })),
    /** What the module names each Edge Point it records for an outcome of the activity. */
    edgeLabel: text,
    maxAttempts: z.int().nullish(),
});
export type SourceActivity = z.output<typeof activitySchema>;

const breakpointSchema = z.looseObject({
    ...positioned,
    breakpoint: z.int(),
    dcIncrease: z.int().nullish(),
    description: text,
    inUse: flag,
});
export type SourceBreakpoint = z.output<typeof breakpointSchema>;

const eventSchema = z.looseObject({
    id: z.string().min(1),
    name: text,
    background: text,
    premise: text,
    gmNotes: text,
    started: flag,
    awarenessPoints: z
        .looseObject({ current: liveNumber, hidden: liveNumber, breakpoints: recordOf(breakpointSchema) })
        .prefault({}),
    edgePoints: recordOf(z.unknown()),
    objectives: recordOf(objectiveSchema),
    complications: recordOf(complicationSchema),
    opportunities: recordOf(opportunitySchema),
    preparations: z.looseObject({ usesPreparation: flag, activities: recordOf(activitySchema) }).prefault({}),
});
export type SourceEvent = z.output<typeof eventSchema>;

export const exportSchema = z.looseObject({ infiltration: z.record(z.string(), eventSchema) });

/** Where an element sits. Groups of checks and their skills have no position: they keep their written order. */
const positionOf = (element: object): number =>
    'position' in element && typeof element.position === 'number' ? element.position : Number.POSITIVE_INFINITY;

/** The elements of a source map in the order the module shows them: by `position`, then as written. */
export function inOrder<Element extends object>(record: Record<string, Element>): Element[] {
    return Object.values(record)
        .map((element, index) => ({ element, index }))
        .sort((first, second) => positionOf(first.element) - positionOf(second.element) || first.index - second.index)
        .map(({ element }) => element);
}
