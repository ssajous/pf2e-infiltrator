// The planning arithmetic of the pf2e-infiltration skill's dc-guide.md, section 4, "Sizing IP and AP (the
// feasibility math)". The guide labels all of it an estimate for planning, not a rule.
import { DC_ADJUSTMENTS } from '../dc-table';

/** What one check to overcome an obstacle earns on average: Infiltration Points and Awareness Points. */
export interface CheckRates {
    ip: number;
    ap: number;
}

/** dc-guide.md section 4: at the level-based DC, a mixed party averages about 0.7 IP and 0.45 AP a check. */
export const RATES_AT_LEVEL_DC: CheckRates = { ip: 0.7, ap: 0.45 };

/** dc-guide.md section 4: "Shift these by about 0.1 per 2 points of DC above or below the level DC." */
export const RATE_SHIFT_PER_TWO_DC = 0.1;

const RATE_SHIFT_PER_DC = RATE_SHIFT_PER_TWO_DC / 2;

// The estimate's own rule (`dcOffsetWithinAdjustmentTable`), not the guide's: the guide's shift is a straight line,
// which far enough from the level DC gives no IP at all or AP below zero. The estimate reads no DC further from the
// level-based DC than the widest adjustment of the DC table, and no rate below zero. More than about 6 under the level
// DC the IP rate passes 1, which only an obstacle of 2 IP or more can use (see `withinNeed`).
const WIDEST_DC_OFFSET = Math.max(...Object.values(DC_ADJUSTMENTS).map(Math.abs));

const notBelowZero = (rate: number): number => Math.max(rate, 0);

/** The average IP and AP of a check whose DC is `dcOffset` above (or below, when negative) the level-based DC. */
export function checkRates(dcOffset: number): CheckRates {
    const offset = Math.min(Math.max(dcOffset, -WIDEST_DC_OFFSET), WIDEST_DC_OFFSET);
    return {
        ip: notBelowZero(RATES_AT_LEVEL_DC.ip - RATE_SHIFT_PER_DC * offset),
        ap: notBelowZero(RATES_AT_LEVEL_DC.ap + RATE_SHIFT_PER_DC * offset),
    };
}
