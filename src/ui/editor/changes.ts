import { editOfControl } from './controls';
import { DesignEditor } from './design-editor';
import { EDITOR_PART_SELECTOR } from './parts';

/** Commits the edit a changed control asks for, if it asks for one. */
function commitChange(editor: DesignEditor, control: HTMLElement): void {
    delete control.dataset.dirty;
    const asked = editOfControl(control, DesignEditor.newText());
    if (asked) void editor.commitControl(asked);
}

/**
 * Takes a change inside the editor's parts, which core's form submission must not see: the editor's controls have no
 * `name`, and each change is one rules edit. True when the change was the editor's.
 */
export function takeChange(editor: DesignEditor, event: Event): boolean {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.closest(EDITOR_PART_SELECTOR)) return false;
    commitChange(editor, target);
    return true;
}

/**
 * Listens to each rich text editor itself. An open editor that is drawn over saves as it is taken out of the page
 * (`client/applications/elements/prosemirror-editor.mjs`, `disconnectedCallback` calls `save`), and the change it
 * fires then no longer reaches the form, so it is heard where it happens.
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

/** Marks a control the GM types into, so that a redraw before its change is committed keeps what was typed. */
export function markTyping(element: HTMLElement): void {
    element.addEventListener('input', (event) => {
        const control = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-commit]') : null;
        if (control) control.dataset.dirty = 'true';
    });
}
