import { z } from 'zod';
import { DEFINITIONS } from './definitions';
import { type ElementKind, type IdOwner, fieldMeta } from './field-meta';

/**
 * An author's id for a design element. The character set keeps an id usable inside the roll option that names the
 * element (`pf2e-infiltrator:<run>:<element>:<option>`), which pf2e writes in a comma-separated list.
 */
const newIdSchema = () => z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/);
export const idSchema = newIdSchema();

/** The id of the element or check option that the field sits in. */
export const ownIdSchema = (owner: IdOwner) => newIdSchema().register(fieldMeta, { ownId: owner });

/** The id of another element, of one of the kinds named. */
export const pointerTo = (...kinds: ElementKind[]) => newIdSchema().register(fieldMeta, { pointsAt: kinds });

/**
 * The id of a threshold that something waits for: a trigger, or a timer's start. A new one starts at the highest
 * threshold, since the first is usually the one the run opens on.
 */
export const awaitedThreshold = () =>
    newIdSchema().register(fieldMeta, { pointsAt: ['threshold'], starts: 'highestThreshold' });

/** The id of a check option of the element that the field `element`, beside this one, points at. */
export const optionOf = (element: string) => newIdSchema().register(fieldMeta, { optionOf: element });

/** The id Foundry gave a document: a journal, an actor, a user. Foundry owns its format. */
export const foundryIdSchema = z.string().min(1);

export const nameSchema = z.string().min(1);

/** A pf2e slug, such as an action or a trait. Whether pf2e knows it can only be told inside Foundry. */
export const slugSchema = z.string().min(1);

/** Text that an element cannot do without. */
export const requiredTextSchema = z.string().min(1);

/** A line of text shown to the GM or the players. Empty means there is nothing to show. */
export const textSchema = z.string().default('');

/** Text that runs to sentences or paragraphs. */
export const longTextSchema = z.string().register(fieldMeta, { text: 'long' }).default('');

/** Text with formatting, links and inline rolls, which Foundry enriches where it is shown. */
export const richTextSchema = z.string().register(fieldMeta, { text: 'rich' }).default('');

/** The path of an image file. */
export const imagePathSchema = z.string().register(fieldMeta, { text: 'image' }).default('');

const newCountSchema = () => z.int().min(0);
export const countSchema = newCountSchema();

/** A count that tells an element with no name from the others of its kind, such as where a threshold starts. */
export const markingCountSchema = newCountSchema().register(fieldMeta, { marks: true });

export const positiveCountSchema = z.int().min(1);

/** A plain number, or one that grows with the party: `base`, plus `add` for each PC beyond `beyond`. */
export const scaledNumberSchema = z
    .union([countSchema, z.strictObject({ base: countSchema, add: z.int(), beyond: countSchema })])
    .meta({ id: DEFINITIONS.scaledNumber })
    .register(fieldMeta, { starts: 'one' });
export type ScaledNumber = z.infer<typeof scaledNumberSchema>;

const DEGREES = ['criticalSuccess', 'success', 'failure', 'criticalFailure'] as const;
export const degreeSchema = z.enum(DEGREES).register(fieldMeta, { choiceLabels: 'Degree' });
export type Degree = z.infer<typeof degreeSchema>;

/** A flag and the value it is compared with or set to. */
export const flagValueShape = { flag: pointerTo('flag'), value: z.boolean().default(true) };

/** What each audience reads when the infiltration ends one way or the other. */
export const outcomeTextSchema = z.strictObject({ gmText: longTextSchema, playerText: longTextSchema });
