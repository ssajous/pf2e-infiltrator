import { format, localize } from '../../foundry/i18n';
import type { Edit } from '../../rules/editing';
import { drawnOf } from './changes';
import { DesignEditor } from './design-editor';
import { askText, confirmChange, newElementTitle } from './dialogs';
import { EDITOR_PART_SELECTOR } from './parts';
import { UI } from './models/words';

/** A sheet that holds the editor. */
interface WithEditor {
    readonly editor: DesignEditor;
    readonly element: HTMLElement;
}

/**
 * What a press of an editor button asks for, read from the button as it was pressed: a redraw can replace the
 * button before the GM lets go of it, and the press then still says what was meant.
 */
interface Press {
    /** The button's id, which its replacement after a redraw has too. */
    id: string;
    data: Readonly<Record<string, string | undefined>>;
    /** The mark of the design the button was drawn from. */
    drawn?: string;
    /** What the button's drawing saw where its edit is checked: its own `data-seen`, or the design at `seenAt`. */
    pressed?: string;
    /** The kind picked beside an add button. */
    addKind?: string;
}

type EditorAction = (sheet: WithEditor, press: Press) => Promise<void>;

const pathOf = (press: Press): string => press.data.path ?? '';
const flagOf = (press: Press, key: string): boolean => press.data[key] === 'true';

/** Where an edit made with a button is checked: the list a move is in, else the button's own path. */
const seenAtOf = (data: Press['data']): string => data.seenAt ?? data.path ?? '';

/** The kind a new item of a kind-switched list starts as, from the select beside the add button. */
function kindToAdd(button: HTMLElement): string | undefined {
    const select = button.closest('.editor-add')?.querySelector<HTMLSelectElement>('select[data-add-kind]');
    return select?.value || undefined;
}

function pressOf(editor: DesignEditor, button: HTMLElement): Press {
    const data = { ...button.dataset };
    const drawn = drawnOf(button);
    const pressed = data.seen ?? editor.seenOf(seenAtOf(data));
    const addKind = kindToAdd(button);
    return {
        id: button.id,
        data,
        ...(drawn !== undefined && { drawn }),
        ...(pressed !== undefined && { pressed }),
        ...(addKind !== undefined && { addKind }),
    };
}

/** The focus goes back to the button an edit was made with once the edit draws the sheet again. */
const focusBack = (press: Press): { refocus?: string } => (press.id ? { refocus: press.id } : {});

/**
 * What to hand back as seen for a button's edit, once every edit the GM made before the click is written: a click
 * right after typing in a field commits the field first, and that commit changes what the form saw of the field's
 * item and list (`DesignEditor.seenToAct`). Undefined when there is nothing there to act on.
 */
async function seenFor(editor: DesignEditor, press: Press): Promise<string | undefined> {
    await editor.settled();
    return editor.seenToAct({
        seenAt: seenAtOf(press.data),
        ...(press.pressed !== undefined && { pressed: press.pressed }),
        ...(press.drawn !== undefined && { drawn: press.drawn }),
    });
}

/** The words a new element starts with: its name, asked of the GM when it has one, else plain words. */
async function newText(press: Press): Promise<string | undefined> {
    if (!flagOf(press, 'named')) return DesignEditor.newText();
    return askText({
        title: newElementTitle(press.data.label ?? ''),
        label: localize(`${UI}.Name.Label`),
        hint: localize(`${UI}.Name.Hint`),
    });
}

const select: EditorAction = ({ editor }, press) => editor.select(pathOf(press), focusBack(press).refocus);

const add: EditorAction = async ({ editor }, press) => {
    const seen = await seenFor(editor, press);
    if (seen === undefined) return;
    const text = await newText(press);
    if (text === undefined) return;
    const as = press.addKind;
    const made: Edit = { kind: 'add', path: pathOf(press), seen, text, ...(as !== undefined && { as }) };
    await editor.commit(made, { follow: flagOf(press, 'follow'), ...focusBack(press) });
};

/**
 * Takes away an item or an optional field. An element or option is asked about first, with what each run of the
 * design would lose, since nothing undoes it.
 */
const remove: EditorAction = async ({ editor }, press) => {
    const seen = await seenFor(editor, press);
    if (seen === undefined) return;
    const made: Edit = { kind: 'remove', path: pathOf(press), seen };
    if (flagOf(press, 'keyed')) {
        const name = editor.titleAt(pathOf(press)) ?? '';
        const impact = editor.impactOf(made);
        const confirmed = await confirmChange({
            title: format(`${UI}.DeleteDialog.Title`, { name }),
            question: format(`${UI}.DeleteDialog.Content`, { name }),
            ...(impact && { impact }),
        });
        if (!confirmed) return;
    }
    await editor.commit(made, focusBack(press));
};

const duplicate: EditorAction = async ({ editor }, press) => {
    const seen = await seenFor(editor, press);
    if (seen === undefined) return;
    const made: Edit = { kind: 'duplicate', path: pathOf(press), seen };
    await editor.commit(made, { follow: flagOf(press, 'follow'), ...focusBack(press) });
};

/**
 * Moves an item to the place the button names (`data-to`). A move is checked against the list the item is in,
 * which the button names as `seenAt`.
 */
const move: EditorAction = async ({ editor }, press) => {
    const seen = await seenFor(editor, press);
    if (seen === undefined) return;
    const to = Number(press.data.to);
    await editor.commit({ kind: 'move', path: pathOf(press), seen, to }, focusBack(press));
};

/** Renames an id through the rules, so every pointer at it follows, after the runs of the design are weighed. */
const rename: EditorAction = async ({ editor }, press) => {
    const current = press.data.id ?? '';
    const seen = await seenFor(editor, press);
    if (seen === undefined) return;
    const title = format(`${UI}.RenameDialog.Title`, { id: current });
    const id = await askText({
        title,
        label: localize(`${UI}.RenameDialog.Label`),
        hint: localize(`${UI}.RenameDialog.Hint`),
        value: current,
    });
    if (id === undefined || id === current) return;
    const made: Edit = { kind: 'rename', path: pathOf(press), seen, id };
    const impact = editor.impactOf(made);
    if (impact && !(await confirmChange({ title, impact }))) return;
    await editor.commit(made, focusBack(press));
};

/**
 * The editor's buttons, by their names, which carry the module's prefix: a page sheet shares its clicks with the
 * journal's. A structural one ignores the second click of a double click, which would act on the item that has
 * moved into the place of the first.
 */
const ACTIONS: Record<string, { run: EditorAction; once: boolean }> = {
    pf2eInfiltratorEditorSelect: { run: select, once: false },
    pf2eInfiltratorEditorAdd: { run: add, once: true },
    pf2eInfiltratorEditorRemove: { run: remove, once: true },
    pf2eInfiltratorEditorDuplicate: { run: duplicate, once: true },
    pf2eInfiltratorEditorMove: { run: move, once: true },
    pf2eInfiltratorEditorRename: { run: rename, once: true },
};

/** A press that a release has already acted on, by sheet, so that a click after it does not act again. */
const releasedPresses = new WeakMap<WithEditor, string>();

/** The editor's buttons as the sheet's click actions: `this` is the sheet, `target` the button clicked. */
export const EDITOR_ACTIONS: Record<string, ApplicationClickAction<WithEditor>> = Object.fromEntries(
    Object.entries(ACTIONS).map(([name, { run, once }]) => [
        name,
        function (this: WithEditor, event: PointerEvent, target: HTMLElement) {
            if (once && event.detail > 1) return;
            if (target.id && releasedPresses.get(this) === target.id) return;
            return run(this, pressOf(this.editor, target));
        },
    ]),
);

/**
 * Keeps a press of an editor button that a redraw interrupts. Pressing a button can commit the field the GM was
 * typing in (it loses the focus), and that commit draws the sheet again, often before the GM lets go: the button
 * pressed is then gone, and the browser sends its click to no button. So what the button asked for is read when it
 * is pressed, and acted on when the GM lets go over the button that replaced it, the one with the same id.
 */
export function keepPresses(sheet: WithEditor): void {
    let held: { button: HTMLElement; press: Press } | undefined;
    sheet.element.addEventListener(
        'pointerdown',
        (event) => {
            releasedPresses.delete(sheet);
            const button = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-action]') : null;
            const known = button?.dataset.action !== undefined && button.dataset.action in ACTIONS;
            held =
                button && known && event.button === 0 && button.closest(EDITOR_PART_SELECTOR)
                    ? { button, press: pressOf(sheet.editor, button) }
                    : undefined;
        },
        { capture: true },
    );
    sheet.element.addEventListener(
        'pointerup',
        (event) => {
            const pressed = held;
            held = undefined;
            if (!pressed || pressed.button.isConnected || !pressed.press.id) return;
            const over = event.target instanceof Element ? event.target.closest('[id]') : null;
            const action = ACTIONS[pressed.press.data.action ?? ''];
            if (over?.id !== pressed.press.id || !action) return;
            releasedPresses.set(sheet, pressed.press.id);
            // A click, if the browser sends one, comes at once; a later one is the GM's own (a key, say).
            setTimeout(() => releasedPresses.delete(sheet), 0);
            void action.run(sheet, pressed.press);
        },
        { capture: true },
    );
}
