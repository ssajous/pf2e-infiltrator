// The focus list is one tab stop (focus mode spec section 5.10): the arrow keys and Home and End move between its
// buttons, and Enter or Space press one, as any button does. The key table is plain, so that it can be tested.

const MOVES: Record<string, (current: number, count: number) => number> = {
    ArrowUp: (current) => Math.max(current - 1, 0),
    ArrowDown: (current, count) => Math.min(current + 1, count - 1),
    Home: () => 0,
    End: (_current, count) => count - 1,
};

/** The index of the button a key moves to from `current` among `count`, or undefined for a key that does not move. */
export function rowAfterKey(key: string, current: number, count: number): number | undefined {
    return Object.hasOwn(MOVES, key) ? MOVES[key](current, count) : undefined;
}

const listButtons = (list: HTMLElement): HTMLButtonElement[] => [...list.querySelectorAll('button')];

/**
 * Makes one button of the list its tab stop: the one given, else the one with keyboard focus (a render put it back),
 * else the focused item's row, else the first, as when that row is inside a collapsed group. Keyboard focus is read
 * from the list's own document, since a popped-out window has its own.
 */
export function setListTabStop(list: HTMLElement, stop?: HTMLButtonElement): void {
    const buttons = listButtons(list);
    const chosen =
        stop ??
        buttons.find((button) => button === list.ownerDocument.activeElement) ??
        buttons.find((button) => button.getAttribute('aria-current') === 'true') ??
        buttons[0];
    for (const button of buttons) button.tabIndex = button === chosen ? 0 : -1;
}

/** A key pressed with Alt, Ctrl or Meta is a shortcut for the browser or a core keybinding, not a move in the list. */
const isShortcut = ({ altKey, ctrlKey, metaKey }: KeyboardEvent): boolean => altKey || ctrlKey || metaKey;

/**
 * Moves keyboard focus within the list for a key that moves it; the tab stop follows. The key goes no further: core
 * keybindings listen on the window (`client/helpers/interaction/keyboard-manager.mjs:26`) and act while a button
 * outside a form has focus (`:196`), so the arrows would also pan the canvas or move a token.
 */
export function moveInList(list: HTMLElement, event: KeyboardEvent): void {
    if (isShortcut(event)) return;
    const buttons = listButtons(list);
    const current = buttons.findIndex((button) => button === event.target);
    const next = current < 0 ? undefined : rowAfterKey(event.key, current, buttons.length);
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    setListTabStop(list, buttons[next]);
    buttons[next].focus();
}
