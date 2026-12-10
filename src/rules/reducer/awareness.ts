import type { TrackThreshold } from '../awareness';
import type { ApPool } from '../schema/effects';
import type { Ledger, Replay } from './replay';

export const totalAp = ({ ap }: Ledger): number => ap.visible + ap.hidden;

/**
 * Whether the run has reached a total: the total has been at or above it at some point, even if it has dropped
 * since. Bands, thresholds and failure are all reached in this one sense.
 */
export const hasReached = ({ highestTotalAp }: Pick<Ledger, 'highestTotalAp'>, total: number): boolean =>
    highestTotalAp >= total;

/** The threshold in force: the last one at or below the total. */
export function currentStep({ track, ledger }: Replay): TrackThreshold | undefined {
    return track.filter((step) => step.from <= totalAp(ledger)).at(-1);
}

/** The DC increase in force: that of the threshold in force. The design says which checks it applies to. */
export const dcIncreaseInForce = (replay: Replay): number => currentStep(replay)?.dcIncrease ?? 0;

/** Where each band starts: its first threshold. */
function bandStarts(track: TrackThreshold[]): TrackThreshold[] {
    return track.filter((step, index) => track.findIndex(({ band }) => band === step.band) === index);
}

export function bandStart({ track }: Replay, band: string): number | undefined {
    return track.find((step) => step.band === band)?.from;
}

/** The start of the highest band the total has ever reached. */
export function highestBandStep({ track, ledger }: Replay): TrackThreshold | undefined {
    return bandStarts(track)
        .filter((step) => hasReached(ledger, step.from))
        .at(-1);
}

/** The start of the next band above the total, which is where a jump lands. Nothing in the last band. */
export function nextBandStep({ track, ledger }: Replay): TrackThreshold | undefined {
    return bandStarts(track).find((step) => step.from > totalAp(ledger));
}

/** The lowest total a reduction by the rules can reach: the start option's minimum, and the band floor when on. */
export function apFloor(replay: Replay): number {
    const { design, ledger } = replay;
    const bandFloor = design.awareness.floor === 'highestBandReached' ? (highestBandStep(replay)?.from ?? 0) : 0;
    return Math.max(ledger.minimumAp, bandFloor);
}

function setAp(replay: Replay, pool: ApPool, value: number): void {
    const { ledger } = replay;
    const amount = value - ledger.ap[pool];
    if (amount === 0) return;
    ledger.ap[pool] = value;
    ledger.highestTotalAp = Math.max(ledger.highestTotalAp, totalAp(ledger));
    replay.changes.push({ kind: 'ap', pool, amount });
}

/** The GM's own change. The floor never holds it back; a pool only stops at 0. */
export function adjustApByHand(replay: Replay, pool: ApPool, amount: number): void {
    setAp(replay, pool, Math.max(0, replay.ledger.ap[pool] + amount));
}

/** A change the rules or the design make. A reduction stops at the floor and never raises a total already below it. */
export function changeAp(replay: Replay, pool: ApPool, amount: number): void {
    const { ledger } = replay;
    if (amount >= 0) return setAp(replay, pool, ledger.ap[pool] + amount);
    const room = Math.max(0, totalAp(ledger) - apFloor(replay));
    setAp(replay, pool, ledger.ap[pool] - Math.min(-amount, room, ledger.ap[pool]));
}

// Any jump that moves the total counts toward one jump per encounter, whoever made it. That count only tells the GM
// when the jump button should ask first; it never holds a jump back. A jump made while the party prepares is in no
// encounter, so it does not count.
function raiseTotalApTo(replay: Replay, total: number, pool: ApPool): void {
    const { ledger } = replay;
    if (total <= totalAp(ledger)) return;
    changeAp(replay, pool, total - totalAp(ledger));
    if (ledger.phase !== 'preparation') ledger.jumpedThisRound = true;
}

/** The pool a jump adds to. Players may be shown it: a jump is the house visibly on alert. */
const JUMP_POOL: ApPool = 'visible';

/** Adds the AP that brings the total to the start of the next band. Does nothing in the last band. */
export function jumpToNextBand(replay: Replay, pool: ApPool = JUMP_POOL): void {
    const next = nextBandStep(replay);
    if (next) raiseTotalApTo(replay, next.from, pool);
}

/** Raises the total to the start of the named band. Does nothing when it is already there or beyond. */
export function jumpToBand(replay: Replay, band: string, pool: ApPool = JUMP_POOL): void {
    const start = bandStart(replay, band);
    if (start !== undefined) raiseTotalApTo(replay, start, pool);
}
