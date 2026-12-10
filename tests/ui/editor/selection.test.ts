import { describe, expect, it } from 'vitest';
import { OVERVIEW } from '../../../src/ui/editor/models/navigation';
import { selectionAfter, shownSelection } from '../../../src/ui/editor/models/selection';

const after = (
    selected: string,
    kind: 'add' | 'duplicate' | 'rename' | 'remove' | 'set',
    subject: string,
    follow: boolean,
    gone: string[] = [],
) => selectionAfter({ selected, edit: { kind }, subject, follow, resolves: (path) => !gone.includes(path) });

describe('selectionAfter', () => {
    it('moves to a new or copied element made from the navigation', () => {
        expect(after('obstacles', 'add', 'obstacles.new-obstacle', true)).toBe('obstacles.new-obstacle');
        expect(after('obstacles.gate', 'duplicate', 'obstacles.gate-2', true)).toBe('obstacles.gate-2');
    });

    it('stays where it is after an edit made inside the form', () => {
        expect(after('obstacles.gate', 'add', 'obstacles.gate.options.option-3', false)).toBe('obstacles.gate');
        expect(after(OVERVIEW, 'set', 'round', false)).toBe(OVERVIEW);
    });

    it('follows the selected element when it is renamed, and not when something inside it is', () => {
        expect(after('obstacles.gate', 'rename', 'obstacles.door', false, ['obstacles.gate'])).toBe('obstacles.door');
        expect(after('obstacles.gate', 'rename', 'obstacles.gate.options.pry', false)).toBe('obstacles.gate');
    });

    it('leaves a deleted selection for the navigation to fall back to its part', () => {
        expect(after('obstacles.gate', 'remove', 'obstacles', false, ['obstacles.gate'])).toBe('obstacles.gate');
    });
});

describe('shownSelection', () => {
    const shown = new Set([OVERVIEW, 'obstacles', 'obstacles.gate']);

    it('keeps a selection the navigation shows', () => {
        expect(shownSelection('obstacles.gate', 'obstacles', shown)).toBe('obstacles.gate');
    });

    it('falls back to the part it was in, else to the overview, when what was selected is gone', () => {
        expect(shownSelection('obstacles.door', 'obstacles', shown)).toBe('obstacles');
        expect(shownSelection('flags.gone', 'flags', shown)).toBe(OVERVIEW);
    });
});
