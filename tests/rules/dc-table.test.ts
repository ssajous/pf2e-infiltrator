import { describe, expect, it } from 'vitest';
import { DC_ADJUSTMENTS, levelDc } from '../../src/rules/dc-table';

describe('levelDc', () => {
    // GM Core Difficulty Classes, Level-Based DCs (https://2e.aonprd.com/Rules.aspx?ID=2627).
    it.each([
        [0, 14],
        [1, 15],
        [3, 18],
        [5, 20],
        [9, 26],
        [10, 27],
        [12, 30],
        [15, 34],
        [20, 40],
        [21, 42],
        [25, 50],
    ])('level %i is DC %i', (level, dc) => {
        expect(levelDc(level)).toBe(dc);
    });

    it('uses the nearest row for a level outside the table', () => {
        expect(levelDc(-3)).toBe(levelDc(0));
        expect(levelDc(40)).toBe(levelDc(25));
    });
});

describe('DC_ADJUSTMENTS', () => {
    // GM Core Difficulty Classes, DC Adjustments (https://2e.aonprd.com/Rules.aspx?ID=2627).
    it('matches the DC Adjustments table', () => {
        expect(DC_ADJUSTMENTS).toEqual({
            incrediblyEasy: -10,
            veryEasy: -5,
            easy: -2,
            standard: 0,
            hard: 2,
            veryHard: 5,
            incrediblyHard: 10,
        });
    });
});
