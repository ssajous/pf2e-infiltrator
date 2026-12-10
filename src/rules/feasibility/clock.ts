import type { Design } from '../schema/design';

type Clock = Design['clock'];

/** What End round adds at the end of `round`: the latest change in force by then, or the clock's own amount. */
function amountAt(clock: Clock, round: number): number {
    const inForce = clock.changes
        .filter(({ fromRound }) => fromRound <= round)
        .reduce((latest, change) => (change.fromRound >= latest.fromRound ? change : latest), {
            fromRound: 0,
            amount: clock.amount,
        });
    return inForce.amount;
}

/**
 * The AP the clock adds over the expected rounds. dc-guide.md section 4 counts it as "1 x rounds" with the core clock,
 * partial rounds included (3.5 rounds, 3.5 AP); a changed clock is counted round by round at its own amount, a
 * partial last round pro rata, and a clock that is off adds nothing.
 */
export function clockAp(clock: Clock, rounds: number): number {
    if (!clock.enabled) return 0;
    let ap = 0;
    for (let round = 1; round - 1 < rounds; round++) ap += amountAt(clock, round) * Math.min(1, rounds - (round - 1));
    return ap;
}
