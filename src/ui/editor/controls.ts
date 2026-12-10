import type { Edit, FieldPath } from '../../rules/editing';

/** A form control that commits an edit, with what it says about itself in its data attributes. */
type Control = HTMLElement & {
    value?: unknown;
    checked?: boolean;
    defaultValue?: string;
    defaultChecked?: boolean;
    validity?: { badInput: boolean };
    options?: ArrayLike<{ value: string; defaultSelected: boolean }>;
};

/** What a changed control asks for. */
export type ControlEdit =
    /** An edit, the raw value to show again if it is refused, and the value the control was drawn with. */
    | { edit: Edit; attempt?: unknown; shown: string }
    /** No edit: what the GM entered cannot be read, for the reason this code words. */
    | { unreadable: 'badNumber'; path: FieldPath };

const valueOf = (control: Control): string => String(control.value ?? '');

/**
 * The value a control was drawn with, as text: what the form showed before the GM changed it. A rich text editor and
 * an image picker take their value attribute away when they start, so the template keeps it in `data-shown`.
 */
export function shownValueOf(control: Control): string {
    if (control.dataset.shown !== undefined) return control.dataset.shown;
    if (control.defaultChecked !== undefined && control.dataset.control === 'toggle') {
        return String(control.defaultChecked);
    }
    if (control.options) return Array.from(control.options).find((option) => option.defaultSelected)?.value ?? '';
    return control.defaultValue ?? '';
}

type ByControl = (control: Control, path: FieldPath, seen: string) => { edit: Edit; attempt?: unknown };

/** How each kind of control turns what the GM entered into an edit of its field. */
const BY_CONTROL: Record<string, ByControl> = {
    text: (control, path, seen) => ({
        edit: { kind: 'set', path, seen, value: valueOf(control) },
        attempt: valueOf(control),
    }),
    // An empty number takes the field away: an optional one is left out, one with a default goes back to it, and the
    // parser refuses it for any other.
    number: (control, path, seen) => {
        const raw = valueOf(control);
        if (raw.trim() === '') return { edit: { kind: 'remove', path, seen } };
        return { edit: { kind: 'set', path, seen, value: Number(raw) }, attempt: raw };
    },
    toggle: (control, path, seen) => ({ edit: { kind: 'set', path, seen, value: control.checked === true } }),
    choice: (control, path, seen) => ({ edit: { kind: 'set', path, seen, value: valueOf(control) } }),
    pointer: (control, path, seen) => ({ edit: { kind: 'set', path, seen, value: valueOf(control) } }),
};

/**
 * The edit a changed control asks for: `data-commit` is `set` for a value or `switch` for a change of kind or form,
 * `data-path` the field, `data-control` the kind of control and `data-seen` what the form showed there. Undefined
 * for a control that commits nothing by itself.
 */
export function editOfControl(control: Control, newText: string): ControlEdit | undefined {
    const { commit, path, seen } = control.dataset;
    if (path === undefined || seen === undefined) return undefined;
    const shown = shownValueOf(control);
    if (commit === 'switch') {
        return { edit: { kind: 'switch', path, seen, to: valueOf(control), text: newText }, shown };
    }
    const byControl = commit === 'set' ? BY_CONTROL[control.dataset.control ?? ''] : undefined;
    if (!byControl) return undefined;
    // A number field reads text it cannot make a number of as empty, which must not clear the field.
    if (control.validity?.badInput) return { unreadable: 'badNumber', path };
    return { ...byControl(control, path, seen), shown };
}
