import { describe, expect, it } from 'vitest';
import { type ControlEdit, editOfControl } from '../../../src/ui/editor/controls';

/** A control as the editor reads it: its data attributes, its value, what it was drawn with. */
const control = (dataset: Record<string, string>, value?: string, extra: Record<string, unknown> = {}) =>
    ({ dataset: { seen: 'seen', ...dataset }, value, defaultValue: 'drawn', ...extra }) as unknown as HTMLElement;

const editOf = (asked: ControlEdit | undefined) => (asked && 'edit' in asked ? asked.edit : undefined);

describe('editOfControl', () => {
    it('sets text as it is typed, with what the form saw, keeping it to show again and what it was drawn with', () => {
        expect(editOfControl(control({ commit: 'set', control: 'text', path: 'round' }, ' an hour '), 'New')).toEqual({
            edit: { kind: 'set', path: 'round', seen: 'seen', value: ' an hour ' },
            attempt: ' an hour ',
            shown: 'drawn',
        });
    });

    it('sets a number as a number, and takes the field away when it is emptied', () => {
        const at = { commit: 'set', control: 'number', path: 'awareness.failAt' };
        expect(editOf(editOfControl(control(at, '12'), 'New'))).toEqual({
            kind: 'set',
            path: 'awareness.failAt',
            seen: 'seen',
            value: 12,
        });
        expect(editOf(editOfControl(control(at, ' '), 'New'))).toEqual({
            kind: 'remove',
            path: 'awareness.failAt',
            seen: 'seen',
        });
    });

    it('makes one edit for each change a number field fires, as each spinner click does', () => {
        const at = { commit: 'set', control: 'number', path: 'awareness.failAt' };
        const edits = ['11', '12'].map((value) => editOf(editOfControl(control(at, value), 'New')));
        expect(edits).toEqual([
            { kind: 'set', path: 'awareness.failAt', seen: 'seen', value: 11 },
            { kind: 'set', path: 'awareness.failAt', seen: 'seen', value: 12 },
        ]);
    });

    it("makes no edit of a rich text editor's own source view, which carries no way to commit", () => {
        const source = { dataset: {}, value: '<p>half</p>', defaultValue: '' } as unknown as HTMLElement;
        expect(editOfControl(source, 'New')).toBeUndefined();
    });

    it('makes no edit of a number it cannot read, which an input reports as empty', () => {
        const at = { commit: 'set', control: 'number', path: 'awareness.failAt' };
        expect(editOfControl(control(at, '', { validity: { badInput: true } }), 'New')).toEqual({
            unreadable: 'badNumber',
            path: 'awareness.failAt',
        });
    });

    it('sets a toggle from whether it is checked, and a choice or pointer from its value', () => {
        const toggle = control({ commit: 'set', control: 'toggle', path: 'f' }, 'on', {
            checked: true,
            defaultChecked: false,
        });
        expect(editOfControl(toggle, 'New')).toMatchObject({ edit: { value: true }, shown: 'false' });
        const pointer = control({ commit: 'set', control: 'pointer', path: 'p' }, 'gate', {
            options: [
                { value: 'door', defaultSelected: true },
                { value: 'gate', defaultSelected: false },
            ],
        });
        expect(editOfControl(pointer, 'New')).toMatchObject({ edit: { kind: 'set', value: 'gate' }, shown: 'door' });
    });

    it('takes what a rich text or image control was drawn with from the attribute the template keeps', () => {
        const rich = control({ commit: 'set', control: 'text', path: 't', shown: '<p>old</p>' }, '<p>new</p>');
        expect(editOfControl(rich, 'New')).toMatchObject({ shown: '<p>old</p>' });
    });

    it('switches a kind or a form, with words for whatever the new kind needs', () => {
        expect(
            editOf(editOfControl(control({ commit: 'switch', path: 'timers.t.effects.0' }, 'bonusNote'), 'New')),
        ).toEqual({
            kind: 'switch',
            path: 'timers.t.effects.0',
            seen: 'seen',
            to: 'bonusNote',
            text: 'New',
        });
    });

    it('commits nothing for a control without a field, a way to commit or what the form saw', () => {
        expect(editOfControl(control({ control: 'text', path: 'round' }, 'x'), 'New')).toBeUndefined();
        expect(editOfControl(control({ commit: 'set', control: 'text' }, 'x'), 'New')).toBeUndefined();
        const unseen = {
            dataset: { commit: 'set', control: 'text', path: 'round' },
            value: 'x',
        } as unknown as HTMLElement;
        expect(editOfControl(unseen, 'New')).toBeUndefined();
    });
});
