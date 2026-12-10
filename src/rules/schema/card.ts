import { z } from 'zod';
import { CARD_SCHEMA_VERSION } from '../migrations';
import { idSchema } from './common';
import { type SchemaError, schemaErrors } from './errors';

/** The kinds of design element a player card can show. The later kinds of card join this list. */
const CARD_KINDS = ['obstacle'] as const;

/** A player card stores only what it shows. It draws itself from the design and the run's state. */
const cardSchema = z.strictObject({
    schemaVersion: z.literal(CARD_SCHEMA_VERSION),
    kind: z.enum(CARD_KINDS),
    id: idSchema,
});

export type Card = z.infer<typeof cardSchema>;

/** What a card shows: the kind and the id of a design element. */
export type CardSubject = Pick<Card, 'kind' | 'id'>;

/** A new card of the current schema version. */
export const newCard = (subject: CardSubject): Card => ({ schemaVersion: CARD_SCHEMA_VERSION, ...subject });

export type ParsedCard = { ok: true; card: Card } | { ok: false; errors: SchemaError[] };

/** Validates a card of the current schema version. Run `migrateCard` first on stored data. */
export function parseCard(raw: unknown): ParsedCard {
    const parsed = cardSchema.safeParse(raw);
    return parsed.success ? { ok: true, card: parsed.data } : { ok: false, errors: schemaErrors(parsed.error) };
}

/** The JSON Schema of a card as it is stored. */
export function cardJsonSchema(): Record<string, unknown> {
    return z.toJSONSchema(cardSchema, { io: 'input' });
}
