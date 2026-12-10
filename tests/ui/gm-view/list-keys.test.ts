import { describe, expect, it } from 'vitest';
import { rowAfterKey } from '../../../src/ui/gm-view/list-keys';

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
