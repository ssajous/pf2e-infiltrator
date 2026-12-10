import { describe, expect, it } from 'vitest';
import { checkRates } from '../../../src/rules/feasibility/rates';

describe('checkRates', () => {
    it('is about 0.7 IP and 0.45 AP a check at the level-based DC (dc-guide.md section 4)', () => {
        expect(checkRates(0)).toEqual({ ip: 0.7, ap: 0.45 });
    });

    it('shifts by 0.1 for each 2 points of DC above or below the level-based DC', () => {
        expect(checkRates(2).ip).toBeCloseTo(0.6);
        expect(checkRates(2).ap).toBeCloseTo(0.55);
        expect(checkRates(-2).ip).toBeCloseTo(0.8);
        expect(checkRates(-2).ap).toBeCloseTo(0.35);
        expect(checkRates(-1).ip).toBeCloseTo(0.75);
    });

    // The guide's note on 1 IP obstacles: about 1.4 checks at the level DC, 1.25 at 2 below, 1.7 at 2 above.
    it.each([
        [0, 1.4],
        [-2, 1.25],
        [2, 1.7],
    ])('reproduces the guide: a 1 IP obstacle at a DC offset of %i costs about %f checks', (offset, checks) => {
        expect(1 / checkRates(offset).ip).toBeCloseTo(checks, 1);
    });

    it('never gives a negative rate or a zero IP rate, however far the DC is from the level-based DC', () => {
        for (const offset of [-40, -12, 12, 40]) {
            const { ip, ap } = checkRates(offset);
            expect(ip).toBeGreaterThan(0);
            expect(ap).toBeGreaterThanOrEqual(0);
        }
        expect(checkRates(40)).toEqual(checkRates(10));
        expect(checkRates(-40)).toEqual(checkRates(-10));
    });
});
