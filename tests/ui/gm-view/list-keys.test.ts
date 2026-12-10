import { describe, expect, it, vi } from 'vitest';
import { moveInList, rowAfterKey, setListTabStop } from '../../../src/ui/gm-view/list-keys';

describe('rowAfterKey', () => {
    it('moves up and down one row, stopping at the ends', () => {
        expect(rowAfterKey('ArrowDown', 0, 3)).toBe(1);
        expect(rowAfterKey('ArrowDown', 2, 3)).toBe(2);
        expect(rowAfterKey('ArrowUp', 1, 3)).toBe(0);
        expect(rowAfterKey('ArrowUp', 0, 3)).toBe(0);
    });

    it('jumps to the first and last rows', () => {
        expect(rowAfterKey('Home', 2, 5)).toBe(0);
        expect(rowAfterKey('End', 0, 5)).toBe(4);
    });

    it('leaves every other key alone, Enter and Space included', () => {
        for (const key of ['Enter', ' ', 'Tab', 'ArrowLeft', 'a']) expect(rowAfterKey(key, 1, 3)).toBeUndefined();
    });
});

/** A list of three buttons in a window of its own, the second one with keyboard focus. Tests run without a DOM. */
function poppedOutList() {
    const buttons = [0, 1, 2].map(() => ({ tabIndex: 0, focus: vi.fn(), getAttribute: () => null }));
    const list = { querySelectorAll: () => buttons, ownerDocument: { activeElement: buttons[1] } };
    return { list: list as unknown as HTMLElement, buttons };
}

const keyDown = (target: unknown, key: string, modifiers: Partial<KeyboardEvent> = {}) =>
    ({
        key,
        target,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        ...modifiers,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
    }) as unknown as KeyboardEvent;

describe('moveInList', () => {
    it('moves keyboard focus and the tab stop, and keeps the key from core keybindings', () => {
        const { list, buttons } = poppedOutList();
        const event = keyDown(buttons[1], 'ArrowDown');
        moveInList(list, event);
        expect(buttons[2].focus).toHaveBeenCalled();
        expect(buttons.map(({ tabIndex }) => tabIndex)).toEqual([-1, -1, 0]);
        expect(event.preventDefault).toHaveBeenCalled();
        expect(event.stopPropagation).toHaveBeenCalled();
    });

    it.each(['altKey', 'ctrlKey', 'metaKey'])('leaves an arrow with %s held to the browser and core', (modifier) => {
        const { list, buttons } = poppedOutList();
        const event = keyDown(buttons[1], 'ArrowDown', { [modifier]: true });
        moveInList(list, event);
        expect(buttons[2].focus).not.toHaveBeenCalled();
        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(event.stopPropagation).not.toHaveBeenCalled();
    });
});

describe('setListTabStop', () => {
    it('keeps the tab stop on the button with keyboard focus in the window the list is in, popped out or not', () => {
        const { list } = poppedOutList();
        setListTabStop(list);
        expect(
            (list.querySelectorAll('button') as unknown as { tabIndex: number }[]).map(({ tabIndex }) => tabIndex),
        ).toEqual([-1, 0, -1]);
    });
});
