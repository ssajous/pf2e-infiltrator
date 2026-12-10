import { describe, expect, it } from 'vitest';
import { resolveScaled } from '../../src/rules/scaled';

describe('resolveScaled', () => {
    it('gives a plain number to a party of any size', () => {
        expect(resolveScaled(6, 3)).toBe(6);
        expect(resolveScaled(6, 7)).toBe(6);
    });

    it.each([
        [4, 6],
        [5, 7],
        [6, 8],
    ])('gives 6, plus 1 per PC beyond 4, to a party of %i as %i', (partySize, expected) => {
        expect(resolveScaled({ base: 6, add: 1, beyond: 4 }, partySize)).toBe(expected);
    });

    it('gives the base to a party at or below the size it scales from', () => {
        expect(resolveScaled({ base: 6, add: 2, beyond: 4 }, 3)).toBe(6);
        expect(resolveScaled({ base: 6, add: 2, beyond: 4 }, 0)).toBe(6);
    });

    it('adds more than 1 per PC when asked to', () => {
        expect(resolveScaled({ base: 15, add: 2, beyond: 4 }, 6)).toBe(19);
    });
});
