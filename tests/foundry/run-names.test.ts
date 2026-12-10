import { describe, expect, it } from 'vitest';
import { freeName } from '../../src/foundry/run-names';

const numbered = (number: string) => `Heist (run ${number})`;
const named = (...names: string[]) => freeName('Heist (run)', numbered, new Set(names));

describe('freeName', () => {
    it('keeps the plain name while no journal has it or a numbered one', () => {
        expect(named('Heist')).toBe('Heist (run)');
    });

    it('numbers from 2 once the plain name is taken', () => {
        expect(named('Heist', 'Heist (run)')).toBe('Heist (run 2)');
    });

    it('takes one past the highest number in use, however few journals have one', () => {
        expect(named('Heist', 'Heist (run 9)')).toBe('Heist (run 10)');
        expect(named('Heist', 'Heist (run 5)', 'Heist (run 6)')).toBe('Heist (run 7)');
        expect(named('Heist (run)', 'Heist (run 2)', 'Heist (run 4)')).toBe('Heist (run 5)');
    });

    it('gives a number again only once no journal has it or a higher one', () => {
        // The highest-numbered run deleted: its number is the highest in use no more.
        expect(named('Heist (run)', 'Heist (run 2)')).toBe('Heist (run 3)');
        expect(named('Heist (run 3)')).toBe('Heist (run 4)');
    });

    it('reads only names of the numbered pattern', () => {
        expect(named('Heist (run 2b)', 'Other (run 8)')).toBe('Heist (run)');
    });
});
