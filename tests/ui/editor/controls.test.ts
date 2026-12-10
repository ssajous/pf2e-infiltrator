import { describe, expect, it } from 'vitest';
import { editOfControl } from '../../../src/ui/editor/controls';

/** A control as the editor reads it: its data attributes, its value and whether it is checked. */
const control = (dataset: Record<string, string>, value?: string, checked?: boolean) =>
    ({ dataset, value, checked }) as unknown as HTMLElement;

describe('editOfControl', () => {
    it('sets text as it is typed, and keeps it to show again if it is refused', () => {
        expect(editOfControl(control({ commit: 'set', control: 'text', path: 'round' }, ' an hour '), 'New')).toEqual({
            edit: { kind: 'set', path: 'round', value: ' an hour ' },
            attempt: ' an hour ',
        });
    });

    it('sets a number as a number, and takes the field away when it is emptied', () => {
        const at = { commit: 'set', control: 'number', path: 'awareness.failAt' };
        expect(editOfControl(control(at, '12'), 'New')?.edit).toEqual({
            kind: 'set',
            path: 'awareness.failAt',
            value: 12,
        });
        expect(editOfControl(control(at, ' '), 'New')).toEqual({ edit: { kind: 'remove', path: 'awareness.failAt' } });
    });

    it('sets a toggle from whether it is checked, and a choice or pointer from its value', () => {
        expect(
            editOfControl(control({ commit: 'set', control: 'toggle', path: 'flags.f.initial' }, 'on', true), 'New')
                ?.edit,
        ).toEqual({
            kind: 'set',
            path: 'flags.f.initial',
            value: true,
        });
        expect(editOfControl(control({ commit: 'set', control: 'pointer', path: 'p' }, 'gate'), 'New')?.edit).toEqual({
            kind: 'set',
            path: 'p',
            value: 'gate',
        });
    });

    it('switches a kind or a form, with words for whatever the new kind needs', () => {
        expect(editOfControl(control({ commit: 'switch', path: 'timers.t.effects.0' }, 'bonusNote'), 'New')).toEqual({
            edit: { kind: 'switch', path: 'timers.t.effects.0', to: 'bonusNote', text: 'New' },
        });
    });

    it('hands back what the form showed with the edit, when the form gave it', () => {
        const edit = editOfControl(
            control({ commit: 'set', control: 'choice', path: 'x', token: 'seen' }, 'a'),
            'New',
        )?.edit;
        expect(edit).toEqual({ token: 'seen', kind: 'set', path: 'x', value: 'a' });
    });

    it('commits nothing for a control without a field or a way to commit', () => {
        expect(editOfControl(control({ control: 'text', path: 'round' }, 'x'), 'New')).toBeUndefined();
        expect(editOfControl(control({ commit: 'set', control: 'text' }, 'x'), 'New')).toBeUndefined();
    });
});
