import { describe, expect, it } from 'vitest';
import { freeName } from '../../src/foundry/run-names';

const numbered = (number: number) => `Heist (run ${number})`;

describe('freeName', () => {
    it('keeps the plain name while no journal has it', () => {
        expect(freeName('Heist (run)', numbered, new Set(['Heist']))).toBe('Heist (run)');
    });

    it('numbers from 2, one past the highest number any journal has', () => {
        expect(freeName('Heist (run)', numbered, new Set(['Heist (run)']))).toBe('Heist (run 2)');
        expect(freeName('Heist (run)', numbered, new Set(['Heist (run)', 'Heist (run 2)', 'Heist (run 4)']))).toBe(
            'Heist (run 5)',
        );
    });

    it('never gives a number again after an earlier run is deleted', () => {
        expect(freeName('Heist (run)', numbered, new Set(['Heist (run 3)']))).toBe('Heist (run 4)');
        expect(freeName('Heist (run)', numbered, new Set(['Heist (run)', 'Heist (run 3)']))).toBe('Heist (run 4)');
    });
});
