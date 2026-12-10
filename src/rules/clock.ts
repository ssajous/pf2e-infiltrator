import type { Design } from './schema/design';

/**
 * The Awareness Points that End round adds at the end of `round`: the amount of the latest change in force by
 * then, or the clock's own amount. A clock that is turned off adds nothing.
 */
export function clockAmountAt(clock: Design['clock'], round: number): number {
    if (!clock.enabled) return 0;
    const inForce = clock.changes
        .filter(({ fromRound }) => fromRound <= round)
        .reduce((latest, change) => (change.fromRound >= latest.fromRound ? change : latest), {
            fromRound: 0,
            amount: clock.amount,
        });
    return inForce.amount;
}
