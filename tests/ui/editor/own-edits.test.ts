import { describe, expect, it } from 'vitest';
import { type Edit, applyEdit, formAt } from '../../../src/rules/editing';
import type { Design } from '../../../src/rules/schema/design';
import { OwnEdits, differsOnlyIn, keepsPaths, seenToSend } from '../../../src/ui/editor/models/own-edits';
import { mayRetry } from '../../../src/ui/editor/models/redraw';
import { example } from './helpers';

const markOf = (design: Design): string => formAt(design, '')?.seen ?? '';
const seenAt = (design: Design, path: string): string | undefined => formAt(design, path)?.seen;

/** Makes an edit as the editor does, and records it as the GM's own when `own` is given. */
function made(design: Design, edit: Edit, own?: OwnEdits): Design {
    const result = applyEdit(design, edit);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    own?.record({ from: markOf(design), to: markOf(result.design), inPlace: keepsPaths(edit, result.path, design) });
    return result.design;
}

const effects = 'complications.curious-porter.results.criticalFailure.effects';
const item = `${effects}.0`;
const amount = `${item}.amount`;

describe('keepsPaths', () => {
    const subjectOf = (edit: Edit): string => {
        const result = applyEdit(example, edit);
        if (!result.ok) throw new Error(JSON.stringify(result.errors));
        return result.path;
    };

    it('holds for a value set where it was, and for taking away a field, which shifts nothing', () => {
        expect(keepsPaths({ kind: 'set', path: amount }, amount, example)).toBe(true);
        const clear: Edit = { kind: 'remove', path: `${item}.pool`, whateverIsThere: true };
        expect(keepsPaths(clear, subjectOf(clear), example)).toBe(true);
    });

    it('does not for taking away an item, nor for anything that adds, moves, renames or switches', () => {
        const remove: Edit = { kind: 'remove', path: item, whateverIsThere: true };
        expect(keepsPaths(remove, subjectOf(remove), example)).toBe(false);
        expect(keepsPaths({ kind: 'set', path: 'obstacles.gate.id' }, 'obstacles.door', example)).toBe(false);
        for (const kind of ['add', 'duplicate', 'move', 'rename', 'switch'] as const) {
            expect(keepsPaths({ kind, path: item }, item, example)).toBe(false);
        }
    });
});

describe('differsOnlyIn', () => {
    const own = made(example, { kind: 'set', path: amount, whateverIsThere: true, value: 3 });

    it("holds when only the edit's own top-level field changed", () => {
        expect(differsOnlyIn(example, own, ['complications'])).toBe(true);
    });

    it("does not when another GM's write to another field landed inside the same round trip", () => {
        const both = made(own, { kind: 'set', path: 'obstacles.wharf-door.name', whateverIsThere: true, value: 'X' });
        expect(differsOnlyIn(example, both, ['complications'])).toBe(false);
    });
});

describe('OwnEdits', () => {
    it("holds when nothing came between, or only the GM's own edits in place", () => {
        const own = new OwnEdits();
        expect(own.onlyInPlaceSince('a', 'a')).toBe(true);
        own.record({ from: 'a', to: 'b', inPlace: true });
        own.record({ from: 'b', to: 'c', inPlace: true });
        expect(own.onlyInPlaceSince('a', 'c')).toBe(true);
        expect(own.onlyInPlaceSince('b', 'c')).toBe(true);
    });

    it("does not after the GM's own structural edit, or another GM's edit", () => {
        const own = new OwnEdits();
        own.record({ from: 'a', to: 'b', inPlace: false });
        own.record({ from: 'b', to: 'c', inPlace: true });
        expect(own.onlyInPlaceSince('a', 'c')).toBe(false);
        // Another GM took the design from c to x; the GM's own edit then went on from x.
        own.record({ from: 'x', to: 'y', inPlace: true });
        expect(own.onlyInPlaceSince('c', 'y')).toBe(false);
        expect(own.onlyInPlaceSince('x', 'y')).toBe(true);
    });
});

describe('a structural click after typing in the same item', () => {
    // The GM typed a new amount into the first effect and clicked its remove button. Leaving the field committed the
    // amount; the click waits for that commit, then decides what to hand back as seen.
    const drawn = example;
    const pressed = seenAt(drawn, item);

    it("acts on what the GM's own commit left, which the drawing's seen no longer matches", () => {
        const own = new OwnEdits();
        const now = made(drawn, { kind: 'set', path: amount, seen: seenAt(drawn, amount) ?? '', value: 3 }, own);
        const inPlace = own.onlyInPlaceSince(markOf(drawn), markOf(now));
        const seen = seenToSend({ pressed, fresh: seenAt(now, item), inPlace });
        expect(seen).not.toBe(pressed);
        expect(applyEdit(now, { kind: 'remove', path: item, seen: seen ?? '' })).toMatchObject({ ok: true });
        expect(applyEdit(now, { kind: 'remove', path: item, seen: pressed ?? '' })).toMatchObject({ ok: false });
    });

    it("keeps what was pressed after another GM's edit, so the guard refuses it", () => {
        const own = new OwnEdits();
        const now = made(drawn, { kind: 'set', path: amount, whateverIsThere: true, value: 3 });
        const inPlace = own.onlyInPlaceSince(markOf(drawn), markOf(now));
        expect(seenToSend({ pressed, fresh: seenAt(now, item), inPlace })).toBe(pressed);
    });

    it("keeps what was pressed after the GM's own structural edit, since the path may name another item now", () => {
        const own = new OwnEdits();
        const added = made(drawn, { kind: 'add', path: effects, seen: seenAt(drawn, effects) ?? '', at: 0 }, own);
        const inPlace = own.onlyInPlaceSince(markOf(drawn), markOf(added));
        expect(seenToSend({ pressed, fresh: seenAt(added, item), inPlace })).toBe(pressed);
    });
});

describe('typing committed after a commit of another field of the same item', () => {
    it('is made again at once with what the design holds now', () => {
        const own = new OwnEdits();
        const pool = `${item}.pool`;
        const now = made(example, { kind: 'set', path: amount, seen: seenAt(example, amount) ?? '', value: 3 }, own);
        // The pool's control still has what the first drawing showed, so its edit is stale.
        const stale = applyEdit(now, { kind: 'set', path: pool, seen: seenAt(example, pool) ?? '', value: 'hidden' });
        expect(stale).toMatchObject({ ok: false, errors: [{ code: 'stale' }] });
        const inPlace = own.onlyInPlaceSince(markOf(example), markOf(now));
        const valueAt = (design: Design) => (formAt(design, pool) as { value?: unknown } | undefined)?.value;
        expect(mayRetry({ stored: valueAt(now), shown: String(valueAt(example)), inPlace })).toBe(true);
        expect(
            applyEdit(now, { kind: 'set', path: pool, seen: seenAt(now, pool) ?? '', value: 'hidden' }),
        ).toMatchObject({
            ok: true,
        });
    });
});
