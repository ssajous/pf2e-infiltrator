import { describe, expect, it } from 'vitest';
import { CARD_SCHEMA_VERSION } from '../../../src/rules/migrations';
import { cardJsonSchema, newCard, parseCard } from '../../../src/rules/schema/card';

describe('parseCard', () => {
    it('keeps the version, the kind and the id of the element the card shows', () => {
        expect(parseCard({ schemaVersion: 1, kind: 'obstacle', id: 'wharf-door' })).toEqual({
            ok: true,
            card: { schemaVersion: 1, kind: 'obstacle', id: 'wharf-door' },
        });
    });

    it('rejects a missing version, a kind of element that has no card, and a missing id, with paths', () => {
        const result = parseCard({ kind: 'nothing' });
        if (result.ok) expect.fail('expected the card to be rejected');
        expect(result.errors.map(({ path }) => path)).toEqual([['schemaVersion'], ['kind'], ['id']]);
    });

    it('rejects unknown fields', () => {
        expect(parseCard({ schemaVersion: 1, kind: 'obstacle', id: 'wharf-door', extra: 1 }).ok).toBe(false);
    });
});

describe('newCard', () => {
    it('stamps the current schema version on what the card shows', () => {
        const card = newCard({ kind: 'obstacle', id: 'wharf-door' });
        expect(card).toEqual({ schemaVersion: CARD_SCHEMA_VERSION, kind: 'obstacle', id: 'wharf-door' });
        expect(parseCard(card).ok).toBe(true);
    });
});

describe('cardJsonSchema', () => {
    it('lists the fields a card stores', () => {
        expect(Object.keys(cardJsonSchema().properties as object)).toEqual(['schemaVersion', 'kind', 'id']);
    });
});
