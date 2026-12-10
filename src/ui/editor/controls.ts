import type { Edit, FieldPath } from '../../rules/editing';

/** What the form showed for the target of an edit, which the rules use to refuse an edit made on stale ground. */
export type Token = string | undefined;

/** A form control that commits an edit, with what it says about itself in its data attributes. */
type Control = HTMLElement & { value?: unknown; checked?: boolean };

/**
 * An edit, with the token of what the form showed for its target when the form gave one. The form gives none until
 * the editing rules carry tokens, so for now this hands the edit on as it is.
 */
export const withToken = (edit: Edit, token: Token): Edit =>
    token === undefined ? edit : Object.assign({ token }, edit);

/** The edit a changed control asks for, and the raw value to show again if it is refused. */
export interface ControlEdit {
    edit: Edit;
    attempt?: unknown;
}

const valueOf = (control: Control): string => String(control.value ?? '');

/** How each kind of control turns what the GM entered into an edit of its field. */
const BY_CONTROL: Record<string, (control: Control, path: FieldPath) => ControlEdit> = {
    text: (control, path) => ({ edit: { kind: 'set', path, value: valueOf(control) }, attempt: valueOf(control) }),
    // An empty number takes the field away: an optional one is left out, one with a default goes back to it, and the
    // parser refuses it for any other.
    number: (control, path) => {
        const raw = valueOf(control);
        if (raw.trim() === '') return { edit: { kind: 'remove', path } };
        return { edit: { kind: 'set', path, value: Number(raw) }, attempt: raw };
    },
    toggle: (control, path) => ({ edit: { kind: 'set', path, value: control.checked === true } }),
    choice: (control, path) => ({ edit: { kind: 'set', path, value: valueOf(control) } }),
    pointer: (control, path) => ({ edit: { kind: 'set', path, value: valueOf(control) } }),
};

/**
 * The edit a changed control asks for: `data-commit` is `set` for a value or `switch` for a change of kind or form,
 * `data-path` the field, `data-control` the kind of control and `data-token` what the form showed. Undefined for a
 * control that commits nothing by itself.
 */
export function editOfControl(control: Control, newText: string): ControlEdit | undefined {
    const { commit, path, token } = control.dataset;
    if (path === undefined) return undefined;
    if (commit === 'switch')
        return { edit: withToken({ kind: 'switch', path, to: valueOf(control), text: newText }, token) };
    const byControl = commit === 'set' ? BY_CONTROL[control.dataset.control ?? ''] : undefined;
    if (!byControl) return undefined;
    const { edit, attempt } = byControl(control, path);
    return { edit: withToken(edit, token), ...(attempt !== undefined && { attempt }) };
}
