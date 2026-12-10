import { describe, expect, it } from 'vitest';
import { hiddenOwnership, newlyReached, ownershipShownTo, shownToOf } from '../../src/foundry/card-ownership';

const context = { levels: { none: 0, observer: 2 }, isGm: (user: string) => user === 'gm' };

describe('whom a card page is shown to', () => {
    it('is everyone by the default, the chosen players otherwise, and never a GM', () => {
        expect(shownToOf({ default: 2 }, context)).toBe('everyone');
        expect(shownToOf({ default: 0, gm: 3, p1: 2 }, context)).toEqual(['p1']);
        expect(shownToOf({ default: 0, gm: 3 }, context)).toBeUndefined();
        expect(shownToOf({ default: 0, p1: 1 }, context)).toBeUndefined();
    });
});

describe('showing a card', () => {
    it('adds a second chosen player to the first, with the default at none', () => {
        const first = ownershipShownTo(undefined, ['p1'], context);
        expect(first).toEqual({ default: 0, p1: 2 });
        expect(ownershipShownTo(first, ['p2'], context)).toEqual({ default: 0, p1: 2, p2: 2 });
    });

    it('lets everyone cover the chosen players, and keeps everyone when one player is added later', () => {
        expect(ownershipShownTo({ default: 0, p1: 2 }, 'everyone', context)).toEqual({ default: 2 });
        expect(ownershipShownTo({ default: 2 }, ['p1'], context)).toEqual({ default: 2 });
    });

    it('drops the GM the page was created for', () => {
        expect(ownershipShownTo({ default: 0, gm: 3, p1: 2 }, ['p2'], context)).toEqual({ default: 0, p1: 2, p2: 2 });
    });

    it('says whom it newly reached', () => {
        expect(newlyReached(undefined, ['p1'])).toEqual(['p1']);
        expect(newlyReached(['p1'], ['p1', 'p2'])).toEqual(['p2']);
        expect(newlyReached(['p1'], ['p1'])).toBeUndefined();
        expect(newlyReached(['p1'], 'everyone')).toBe('everyone');
        expect(newlyReached('everyone', ['p1'])).toBeUndefined();
    });

    it('hides a page from every player', () => {
        expect(shownToOf(hiddenOwnership(context), context)).toBeUndefined();
    });
});
