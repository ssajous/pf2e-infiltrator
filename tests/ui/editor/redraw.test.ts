import { describe, expect, it } from 'vitest';
import { carryOver, changeAction, commitsOnLeave, mayRetry } from '../../../src/ui/editor/models/redraw';

const state = (path: string, dirty: boolean, focused: boolean) => ({ path, value: 'typed', dirty, focused });

describe('carryOver', () => {
    it('keeps what the GM typed and where the focus was, for the fields the redrawn form still has', () => {
        const prior = [
            state('a', true, false),
            state('b', false, true),
            state('c', false, false),
            state('d', true, true),
        ];
        expect(carryOver(prior, new Set(['a', 'b', 'c'])).map(({ path }) => path)).toEqual(['a', 'b']);
    });
});

describe('mayRetry', () => {
    it('retries a stale edit when the field still holds what the form showed', () => {
        expect(mayRetry('Old name', 'Old name')).toBe(true);
        expect(mayRetry(3, '3')).toBe(true);
        expect(mayRetry(false, 'false')).toBe(true);
        expect(mayRetry(undefined, '')).toBe(true);
    });

    it('does not when someone changed the field itself', () => {
        expect(mayRetry('New name', 'Old name')).toBe(false);
    });
});

describe('changeAction', () => {
    it('commits a change the GM made to a field that commits', () => {
        expect(changeAction({ commits: true, replacing: false })).toBe('commit');
    });

    it('carries, unsaved, a change the browser fires as a redraw takes a focused field away', () => {
        expect(changeAction({ commits: true, replacing: true })).toBe('carry');
    });

    it("ignores a change from what commits nothing, such as a rich text editor's source view", () => {
        expect(changeAction({ commits: false, replacing: false })).toBe('ignore');
        expect(changeAction({ commits: false, replacing: true })).toBe('ignore');
    });
});

describe('commitsOnLeave', () => {
    it('commits carried typing when the GM leaves the field, but not while a redraw takes it away', () => {
        expect(commitsOnLeave({ dirty: true, replacing: false })).toBe(true);
        expect(commitsOnLeave({ dirty: true, replacing: true })).toBe(false);
        expect(commitsOnLeave({ dirty: false, replacing: false })).toBe(false);
    });
});
