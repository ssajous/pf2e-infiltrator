import { z } from 'zod';
import { RUN_SCHEMA_VERSION } from '../migrations';
import { foundryIdSchema } from './common';
import { type SchemaError, schemaErrors } from './errors';
import { eventIdSchema, eventSchema } from './events';

/**
 * The log is an object keyed by event id, not an array, so that appending or undoing one event is a one-key update
 * of the stored document. `seq` gives the order.
 */
const logSchema = z.record(eventIdSchema, eventSchema).check((context) => {
    for (const [key, event] of Object.entries(context.value)) {
        if (event.id === key) continue;
        context.issues.push({ code: 'custom', input: event.id, path: [key, 'id'], params: { expected: key } });
    }
});
export type Log = z.infer<typeof logSchema>;

const runSchema = z.strictObject({
    schemaVersion: z.literal(RUN_SCHEMA_VERSION),
    /** The journal that holds the design this run plays. */
    designId: foundryIdSchema,
    /** The pf2e party actor whose members are the PCs. */
    partyId: foundryIdSchema.nullable().default(null),
    /** The PCs who have taken their turn this round. The Foundry layer writes it and clears it on End round. */
    hasActed: z.array(foundryIdSchema).default([]),
    log: logSchema.default({}),
});

/** A stored run with every default filled in. Its state is never stored: `reduce` derives it from the log. */
export type Run = z.infer<typeof runSchema>;

export type ParsedRun = { ok: true; run: Run } | { ok: false; errors: SchemaError[] };

/** Validates a run of the current schema version. Run `migrateRun` first on stored data. */
export function parseRun(raw: unknown): ParsedRun {
    const parsed = runSchema.safeParse(raw);
    return parsed.success ? { ok: true, run: parsed.data } : { ok: false, errors: schemaErrors(parsed.error) };
}

/** The JSON Schema of a run as it is stored. */
export function runJsonSchema(): Record<string, unknown> {
    return z.toJSONSchema(runSchema, { io: 'input' });
}
