import { editOfControl } from './controls';
import { DesignEditor } from './design-editor';
import { changeAction, commitsOnLeave } from './models/redraw';
import { EDITOR_PART_SELECTOR } from './parts';

/** The mark of the design a control or button was drawn from: its own when it was carried over, else its part's. */
export const drawnOf = (element: HTMLElement): string | undefined =>
    element.closest<HTMLElement>('[data-drawn]')?.dataset.drawn || undefined;

/** Commits the edit a control asks for, if it asks for one. */
function commitChange(editor: DesignEditor, control: HTMLElement): void {
    delete control.dataset.dirty;
    const asked = editOfControl(control, DesignEditor.newText());
    if (asked) void editor.commitControl(asked, drawnOf(control));
}

/**
 * Takes a change inside the editor's parts, which core's form submission must not see: the editor's controls have no
 * `name`, and each change is one rules edit. True when the change was the editor's.
 */
export function takeChange(editor: DesignEditor, event: Event): boolean {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.closest(EDITOR_PART_SELECTOR)) return false;
    const commits = target.dataset.commit !== undefined;
    if (changeAction({ commits, replacing: editor.replacing }) === 'commit') commitChange(editor, target);
    return true;
}

/**
 * Listens to each rich text editor itself. An open editor that is drawn over saves as it is taken out of the page
 * (`client/applications/elements/prosemirror-editor.mjs`, `disconnectedCallback` calls `save`), and the change it
 * fires then no longer reaches the form, so it is heard where it happens. Unlike a typed field its value cannot be
 * carried to the new editor, so that save is committed.
 */
export function listenToRichText(element: HTMLElement, editor: DesignEditor): void {
    for (const rich of element.querySelectorAll<HTMLElement>('prose-mirror[data-commit]')) {
        rich.addEventListener('change', (event) => {
            // Changes inside it (its source view, a secret block) are not its own.
            if (event.target !== rich) return;
            event.stopPropagation();
            commitChange(editor, rich);
        });
    }
}

/**
 * Marks a control the GM types into, so that a redraw before its change is committed keeps what was typed, and
 * commits such typing when the GM leaves the field without a change event to do it.
 */
export function markTyping(element: HTMLElement, editor: DesignEditor): void {
    element.addEventListener('input', (event) => {
        const control = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-commit]') : null;
        if (control) control.dataset.dirty = 'true';
    });
    element.addEventListener('focusout', (event) => {
        const control = event.target instanceof HTMLElement ? event.target : null;
        if (!control || control.tagName === 'PROSE-MIRROR' || control.dataset.commit === undefined) return;
        if (commitsOnLeave({ dirty: control.dataset.dirty === 'true', replacing: editor.replacing })) {
            commitChange(editor, control);
        }
    });
}
