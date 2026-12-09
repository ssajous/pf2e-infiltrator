import { z } from 'zod';

/**
 * An author's id for a design element. The character set keeps an id usable inside the roll option that names the
 * element (`pf2e-infiltrator:<run>:<element>:<option>`), which pf2e writes in a comma-separated list.
 */
export const idSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/);

/** The id Foundry gave a document: a journal, an actor, a user. Foundry owns its format. */
export const foundryIdSchema = z.string().min(1);

export const nameSchema = z.string().min(1);

/** A pf2e slug, such as an action or a trait. Whether pf2e knows it can only be told inside Foundry. */
export const slugSchema = z.string().min(1);

/** Text that an element cannot do without. */
export const requiredTextSchema = z.string().min(1);

/** Text shown to the GM or the players. Empty means there is nothing to show. */
export const textSchema = z.string().default('');

export const countSchema = z.int().min(0);

export const positiveCountSchema = z.int().min(1);

/** A plain number, or one that grows with the party: `base`, plus `add` for each PC beyond `beyond`. */
export const scaledNumberSchema = z
    .union([countSchema, z.strictObject({ base: countSchema, add: z.int(), beyond: countSchema })])
    .meta({ id: 'ScaledNumber' });
export type ScaledNumber = z.infer<typeof scaledNumberSchema>;

const DEGREES = ['criticalSuccess', 'success', 'failure', 'criticalFailure'] as const;
export const degreeSchema = z.enum(DEGREES);
export type Degree = z.infer<typeof degreeSchema>;

/** A flag and the value it is compared with or set to. */
export const flagValueShape = { flag: idSchema, value: z.boolean().default(true) };

/** What each audience reads when the infiltration ends one way or the other. */
export const outcomeTextSchema = z.strictObject({ gmText: textSchema, playerText: textSchema });
