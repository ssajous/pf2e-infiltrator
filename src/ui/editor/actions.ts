import { format, localize } from '../../foundry/i18n';
import type { Edit } from '../../rules/editing';
import { withToken } from './controls';
import { DesignEditor } from './design-editor';
import { askText, confirmChange, newElementTitle } from './dialogs';
import { UI } from './models/words';

/** A sheet that holds the editor. */
interface WithEditor {
    readonly editor: DesignEditor;
}

/** An editor button's handler: `this` is the sheet, `target` the button with its data attributes. */
type EditorAction = ApplicationClickAction<WithEditor>;

const dataOf = (target: HTMLElement, key: string): string => target.dataset[key] ?? '';
const flagOf = (target: HTMLElement, key: string): boolean => target.dataset[key] === 'true';

/** The edit a button names, with the token of what the form showed for its target. */
const edit = (target: HTMLElement, made: Edit): Edit => withToken(made, target.dataset.token);

/** A second click of a double click would act on the item that has moved into the place of the first. */
const isRepeat = (event: PointerEvent): boolean => event.detail > 1;

/** The kind a new item of a kind-switched list starts as, from the select beside the add button. */
function kindToAdd(target: HTMLElement): string | undefined {
    const select = target.closest('.editor-add')?.querySelector<HTMLSelectElement>('select[data-add-kind]');
    return select?.value || undefined;
}

/** The words a new element starts with: its name, asked of the GM when it has one, else plain words. */
async function newText(target: HTMLElement): Promise<string | undefined> {
    if (!flagOf(target, 'named')) return DesignEditor.newText();
    return askText({
        title: newElementTitle(dataOf(target, 'label')),
        label: localize(`${UI}.Name.Label`),
        hint: localize(`${UI}.Name.Hint`),
    });
}

const select: EditorAction = async function (this, _event, target) {
    await this.editor.select(dataOf(target, 'path'));
};

const add: EditorAction = async function (this, event, target) {
    if (isRepeat(event)) return;
    const text = await newText(target);
    if (text === undefined) return;
    const as = kindToAdd(target);
    const made: Edit = { kind: 'add', path: dataOf(target, 'path'), text, ...(as !== undefined && { as }) };
    await this.editor.commit(edit(target, made), { follow: flagOf(target, 'follow') });
};

/**
 * Takes away an item or an optional field. An element or option is asked about first, with what each run of the
 * design would lose, since nothing undoes it.
 */
const remove: EditorAction = async function (this, event, target) {
    if (isRepeat(event)) return;
    const made = edit(target, { kind: 'remove', path: dataOf(target, 'path') });
    if (flagOf(target, 'keyed')) {
        const name = dataOf(target, 'title');
        const impact = this.editor.impactOf(made);
        const confirmed = await confirmChange({
            title: format(`${UI}.DeleteDialog.Title`, { name }),
            question: format(`${UI}.DeleteDialog.Content`, { name }),
            ...(impact && { impact }),
        });
        if (!confirmed) return;
    }
    await this.editor.commit(made);
};

const duplicate: EditorAction = async function (this, event, target) {
    if (isRepeat(event)) return;
    const made = edit(target, { kind: 'duplicate', path: dataOf(target, 'path') });
    await this.editor.commit(made, { follow: flagOf(target, 'follow') });
};

const move: EditorAction = async function (this, event, target) {
    if (isRepeat(event)) return;
    const to = Number(dataOf(target, 'position')) + Number(dataOf(target, 'step'));
    await this.editor.commit(edit(target, { kind: 'move', path: dataOf(target, 'path'), to }));
};

/** Renames an id through the rules, so every pointer at it follows, after the runs of the design are weighed. */
const rename: EditorAction = async function (this, _event, target) {
    const current = dataOf(target, 'id');
    const id = await askText({
        title: format(`${UI}.RenameDialog.Title`, { id: current }),
        label: localize(`${UI}.RenameDialog.Label`),
        hint: localize(`${UI}.RenameDialog.Hint`),
        value: current,
    });
    if (id === undefined || id === current) return;
    const made = edit(target, { kind: 'rename', path: dataOf(target, 'path'), id });
    const impact = this.editor.impactOf(made);
    if (impact && !(await confirmChange({ title: format(`${UI}.RenameDialog.Title`, { id: current }), impact }))) {
        return;
    }
    await this.editor.commit(made);
};

/** The editor's buttons. Their names carry the module's prefix: a page sheet shares its clicks with the journal's. */
export const EDITOR_ACTIONS = {
    pf2eInfiltratorEditorSelect: select,
    pf2eInfiltratorEditorAdd: add,
    pf2eInfiltratorEditorRemove: remove,
    pf2eInfiltratorEditorDuplicate: duplicate,
    pf2eInfiltratorEditorMove: move,
    pf2eInfiltratorEditorRename: rename,
};
