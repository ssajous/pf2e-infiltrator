import { clockAmountAt } from '../clock';
import type { Replay } from './replay';

/** The Awareness Points that ending the current round adds: none while the clock is off or paused. */
export function clockAmount({ design, ledger }: Replay): number {
    return ledger.clockPaused ? 0 : clockAmountAt(design.clock, ledger.round);
}
