import type { Replay } from './replay';

/** The Awareness Points that ending the current round adds: none while the clock is off or paused. */
export function clockAmount({ design, ledger }: Replay): number {
    const { clock } = design;
    if (!clock.enabled || ledger.clockPaused) return 0;
    const inForce = clock.changes
        .filter(({ fromRound }) => fromRound <= ledger.round)
        .reduce((latest, change) => (change.fromRound >= latest.fromRound ? change : latest), {
            fromRound: 0,
            amount: clock.amount,
        });
    return inForce.amount;
}
