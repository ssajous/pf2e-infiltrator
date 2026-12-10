import { describe, expect, it } from 'vitest';
import { type Edit, applyEdit, formAt } from '../../../src/rules/editing';
import type { Design } from '../../../src/rules/schema/design';
import { OwnEdits } from '../../../src/ui/editor/models/own-edits';
import {
    type ControlState,
    carriedData,
    carryOver,
    changeAction,
    commitsOnLeave,
    mayRetry,
} from '../../../src/ui/editor/models/redraw';
import { example } from './helpers';

const state = (path: string, dirty: boolean, focused: boolean): ControlState => ({
    path,
    value: 'typed',
    dirty,
    focused,
    shown: '',
});

/** Another GM's edit, made on whatever is there. */
function theirs(design: Design, edit: Record<string, unknown> & Pick<Edit, 'kind' | 'path'>): Design {
    const result = applyEdit(design, { ...edit, whateverIsThere: true } as Edit);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    return result.design;
}

const markOf = (design: Design): string => formAt(design, '')?.seen ?? '';
const seenAt = (design: Design, path: string): string => formAt(design, path)?.seen ?? '';

/**
 * Typing carried over a redraw that another GM's edit caused, committed as the carried control would commit it: with
 * what its old drawing showed. Whether it was refused, and whether the editor would make it again at once.
 */
function commitCarried(before: Design, after: Design, path: string, typed: unknown) {
    const prior: ControlState = {
        path: `set:${path}`,
        value: String(typed),
        dirty: true,
        focused: true,
        seen: seenAt(before, path),
        shown: String(formAt(before, path) && (formAt(before, path) as { value: unknown }).value),
        drawn: markOf(before),
    };
    const [carried] = carryOver([prior], new Set([`set:${path}`]));
    const data = carriedData(carried);
    const result = applyEdit(after, { kind: 'set', path, seen: data.seen, value: typed });
    const stored = (formAt(after, path) as { value: unknown } | undefined)?.value;
    const inPlace = new OwnEdits().onlyInPlaceSince(data.drawn, markOf(after));
    return { result, retried: mayRetry({ stored, shown: data.shown, inPlace }) };
}

describe('carried typing', () => {
    it('is refused, and not made again, after another GM changed the same field', () => {
        const path = 'complications.curious-porter.name';
        const after = theirs(example, { kind: 'set', path, value: 'A Nosy Porter' });
        const { result, retried } = commitCarried(example, after, path, 'A Sleepy Porter');
        expect(result).toMatchObject({ ok: false, errors: [{ code: 'stale' }] });
        expect(retried).toBe(false);
    });

    // Two effects that differ only in their pool, so another item at the same position holds the same amount.
    const effects = 'complications.curious-porter.results.criticalFailure.effects';
    const twoLike = theirs(
        theirs(theirs(example, { kind: 'add', path: effects, as: 'ap' }), {
            kind: 'set',
            path: `${effects}.1.amount`,
            value: 2,
        }),
        { kind: 'set', path: `${effects}.1.pool`, value: 'hidden' },
    );

    it.each([
        ['an insert', { kind: 'duplicate', path: `${effects}.1` }, `${effects}.2.amount`],
        ['a move', { kind: 'move', path: `${effects}.1`, to: 0 }, `${effects}.0.amount`],
        ['a delete', { kind: 'remove', path: `${effects}.0` }, `${effects}.0.amount`],
    ] as const)(
        'is refused, and not made again, after %s put another item with the same value at its position',
        (_name, edit, path) => {
            const third = theirs(twoLike, { kind: 'add', path: effects, as: 'ap' });
            const before =
                edit.kind === 'duplicate'
                    ? theirs(third, { kind: 'set', path: `${effects}.2.amount`, value: 2 })
                    : twoLike;
            const after = theirs(before, edit);
            expect(formAt(before, path)).toMatchObject({ value: 2 });
            expect(formAt(after, path)).toMatchObject({ value: 2 });
            expect(seenAt(after, path)).not.toBe(seenAt(before, path));
            const { result, retried } = commitCarried(before, after, path, 5);
            expect(result).toMatchObject({ ok: false, errors: [{ code: 'stale' }] });
            expect(retried).toBe(false);
        },
    );
});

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

describe('carryOver of a number field holding what it cannot read', () => {
    it('keeps the focus there but not the empty value the browser gives, so leaving the field removes nothing', () => {
        const typing = { ...state('set:awareness.failAt', true, true), value: '', unreadable: true };
        const [carried] = carryOver([typing], new Set(['set:awareness.failAt']));
        expect(carried).toMatchObject({ dirty: false, focused: true, unreadable: true });
        expect(commitsOnLeave({ dirty: carried.dirty, replacing: false })).toBe(false);
    });
});

describe('mayRetry', () => {
    it("retries a stale edit after the GM's own edits in place, when the field still holds what the form showed", () => {
        expect(mayRetry({ stored: 'Old name', shown: 'Old name', inPlace: true })).toBe(true);
        expect(mayRetry({ stored: 3, shown: '3', inPlace: true })).toBe(true);
        expect(mayRetry({ stored: false, shown: 'false', inPlace: true })).toBe(true);
        expect(mayRetry({ stored: undefined, shown: '', inPlace: true })).toBe(true);
    });

    it('does not when the field itself changed', () => {
        expect(mayRetry({ stored: 'New name', shown: 'Old name', inPlace: true })).toBe(false);
    });

    it('does not after anything else came between, even when the field holds the same value', () => {
        expect(mayRetry({ stored: 'Old name', shown: 'Old name', inPlace: false })).toBe(false);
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
