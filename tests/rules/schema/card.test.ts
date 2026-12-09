import { describe, expect, it } from 'vitest';
import { cardJsonSchema, parseCard } from '../../../src/rules/schema/card';

describe('parseCard', () => {
    it('keeps the kind and the id of the element the card shows', () => {
        expect(parseCard({ kind: 'obstacle', id: 'wharf-door' })).toEqual({
            ok: true,
            card: { kind: 'obstacle', id: 'wharf-door' },
        });
    });

    it('rejects a kind of element that has no card, and a missing id, with paths', () => {
        const result = parseCard({ kind: 'nothing' });
        if (result.ok) expect.fail('expected the card to be rejected');
        expect(result.errors.map(({ path }) => path)).toEqual([['kind'], ['id']]);
    });

    it('rejects unknown fields', () => {
        expect(parseCard({ kind: 'obstacle', id: 'wharf-door', extra: 1 }).ok).toBe(false);
    });
});

describe('cardJsonSchema', () => {
    it('lists the fields a card stores', () => {
        expect(Object.keys(cardJsonSchema().properties as object)).toEqual(['kind', 'id']);
    });
});
