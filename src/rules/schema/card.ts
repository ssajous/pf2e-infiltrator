import { z } from 'zod';
import { CARD_SCHEMA_VERSION } from '../migrations';
import { idSchema } from './common';
import { type SchemaError, schemaErrors } from './errors';

/** Cards that show one element of the design, named by its id (spec section 9). */
const ELEMENT_CARD_KINDS = ['obstacle', 'complication', 'opportunity', 'objective'] as const;
/** Cards that show the run as a whole, of which a run has one each. */
const RUN_CARD_KINDS = ['preparation', 'howItWorks'] as const;
export const CARD_KINDS = [...ELEMENT_CARD_KINDS, ...RUN_CARD_KINDS] as const;

type ElementCardKind = (typeof ELEMENT_CARD_KINDS)[number];
type RunCardKind = (typeof RUN_CARD_KINDS)[number];
export type CardKind = (typeof CARD_KINDS)[number];

export const isElementKind = (kind: string): kind is ElementCardKind =>
    (ELEMENT_CARD_KINDS as readonly string[]).includes(kind);

export const isRunKind = (kind: string): kind is RunCardKind => (RUN_CARD_KINDS as readonly string[]).includes(kind);

/**
 * A player card stores only what it shows. It draws itself from the design and the run's state. It is one flat object,
 * so that the Foundry data model can list its fields; whether `id` belongs depends on the kind.
 */
const cardSchema = z
    .strictObject({
        schemaVersion: z.literal(CARD_SCHEMA_VERSION),
        kind: z.enum(CARD_KINDS),
        id: idSchema.optional(),
    })
    .superRefine(({ kind, id }, context) => {
        if (isElementKind(kind) && id === undefined)
            context.addIssue({ code: 'custom', path: ['id'], message: 'a card of an element names it' });
        if (!isElementKind(kind) && id !== undefined)
            context.addIssue({ code: 'custom', path: ['id'], message: 'a card of the run names no element' });
    });

/** What a card shows: an element of the design by kind and id, or the run's Preparation or How It Works card. */
export type CardSubject = { kind: ElementCardKind; id: string } | { kind: RunCardKind; id?: undefined };

export type Card = CardSubject & { schemaVersion: typeof CARD_SCHEMA_VERSION };

/** A new card of the current schema version. */
export const newCard = (subject: CardSubject): Card => ({ schemaVersion: CARD_SCHEMA_VERSION, ...subject });

/** Two subjects name the same card. */
export const sameSubject = (first: CardSubject, second: CardSubject): boolean =>
    first.kind === second.kind && first.id === second.id;

export type ParsedCard = { ok: true; card: Card } | { ok: false; errors: SchemaError[] };

/** Validates a card of the current schema version. Run `migrateCard` first on stored data. */
export function parseCard(raw: unknown): ParsedCard {
    const parsed = cardSchema.safeParse(raw);
    // The refinement guarantees the pairing of kind and id that `Card` states.
    return parsed.success ? { ok: true, card: parsed.data as Card } : { ok: false, errors: schemaErrors(parsed.error) };
}

/** The JSON Schema of a card as it is stored. */
export function cardJsonSchema(): Record<string, unknown> {
    return z.toJSONSchema(cardSchema, { io: 'input' });
}
