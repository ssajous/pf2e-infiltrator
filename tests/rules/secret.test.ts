import { describe, expect, it } from 'vitest';
import { rollsSecret } from '../../src/rules/secret';

describe('rollsSecret', () => {
    it('is false for a plain option', () => {
        expect(rollsSecret({ secret: false })).toBe(false);
        expect(rollsSecret({ secret: false }, { traits: ['downtime'] })).toBe(false);
    });

    it('is true when the option says so', () => {
        expect(rollsSecret({ secret: true })).toBe(true);
        expect(rollsSecret({ secret: true }, { traits: ['downtime'] })).toBe(true);
    });

    it('is true for every option of an activity with the secret trait', () => {
        expect(rollsSecret({ secret: false }, { traits: ['downtime', 'secret'] })).toBe(true);
    });
});
