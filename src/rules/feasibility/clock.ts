import { clockAmountAt } from '../clock';
import type { Design } from '../schema/design';

type Clock = Design['clock'];

/**
 * The AP the clock adds over the expected rounds. dc-guide.md section 4 counts it as "1 x rounds" with the core
 * clock, partial rounds included (3.5 rounds, 3.5 AP). The guide has no arithmetic for a clock that a design changed,
 * so the rest is the estimate's own rule (`changedClockRoundByRound`): each round counts at the amount in force in
 * it, a partial last round for its part of that amount, and a clock that is off adds nothing.
 */
export function clockAp(clock: Clock, rounds: number): number {
    let ap = 0;
    for (let round = 1; round - 1 < rounds; round++) {
        ap += clockAmountAt(clock, round) * Math.min(1, rounds - (round - 1));
    }
    return ap;
}
