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

    it('rejects a missing version and a kind of element that has no card, with paths', () => {
        const result = parseCard({ kind: 'nothing' });
        if (result.ok) expect.fail('expected the card to be rejected');
        expect(result.errors.map(({ path }) => path)).toEqual([['schemaVersion'], ['kind']]);
    });

    it('rejects an element card with no id, at the id', () => {
        const result = parseCard({ schemaVersion: 1, kind: 'obstacle' });
        if (result.ok) expect.fail('expected the card to be rejected');
        expect(result.errors.map(({ path }) => path)).toEqual([['id']]);
    });

    it('takes every kind of card, and an id only for the kinds that show an element', () => {
        for (const kind of ['obstacle', 'complication', 'opportunity', 'objective']) {
            expect(parseCard({ schemaVersion: 1, kind, id: 'x' }).ok).toBe(true);
            expect(parseCard({ schemaVersion: 1, kind }).ok).toBe(false);
        }
        for (const kind of ['preparation', 'howItWorks']) {
            expect(parseCard({ schemaVersion: 1, kind }).ok).toBe(true);
            expect(parseCard({ schemaVersion: 1, kind, id: 'x' }).ok).toBe(false);
        }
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
