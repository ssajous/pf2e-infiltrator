import type { Timer } from '../schema/timers';
import { DECLINED, type Replay } from './replay';
import type { TimerState } from './state';

/** A fired timer has no rounds left and waits for the GM. */
const FIRED = 0;

/** Starts a timer the design has. One that is running, or has fired and waits for the GM, is left as it is. */
export function startTimer(replay: Replay, id: string): void {
    const { ledger } = replay;
    const timer = replay.timers.get(id);
    if (!timer || ledger.roundsLeft.has(id)) return;
    ledger.roundsLeft.set(id, timer.rounds);
    ledger.startedBy.set(id, replay.event?.id ?? null);
    replay.changes.push({ kind: 'timerStarted', timer: id });
}

/** A round has ended: every running timer has one round less, and those with none left fire. */
export function tickTimers(replay: Replay): void {
    const { ledger } = replay;
    for (const [timer, roundsLeft] of ledger.roundsLeft) {
        if (roundsLeft === FIRED) continue;
        ledger.roundsLeft.set(timer, roundsLeft - 1);
        if (roundsLeft - 1 > FIRED) continue;
        ledger.attention.push({ kind: 'timer', id: timer });
        replay.changes.push({ kind: 'timerFired', timer });
    }
}

/** Ends a timer, running or fired, so that it can be started again. */
export function clearTimer(replay: Replay, timer: string): void {
    const { ledger } = replay;
    if (!ledger.roundsLeft.delete(timer)) return;
    ledger.startedBy.delete(timer);
    ledger.attention = ledger.attention.filter((item) => !(item.kind === 'timer' && item.id === timer));
    replay.changes.push({ kind: 'timerCleared', timer });
}

/**
 * Whether a timer is the one the GM acted on: in the state the GM saw, and started by the same event. A timer that
 * was started again since is another firing, which the GM has not seen.
 */
export function isAsSeen(replay: Replay, id: string, was: TimerState['status'], startedBy: string | null): boolean {
    const timer = replay.timers.get(id);
    if (!timer) return false;
    const now = timerState(replay, timer);
    return now.status === was && now.status !== 'idle' && now.startedBy === startedBy;
}

/** Ends a timer if it is as the GM saw it when dismissing it. Otherwise the dismissal has nothing to do. */
export function dismissTimer(
    replay: Replay,
    timer: string,
    was: TimerState['status'],
    startedBy: string | null,
): typeof DECLINED | void {
    if (!isAsSeen(replay, timer, was, startedBy)) return DECLINED;
    clearTimer(replay, timer);
}

export function timerState({ ledger }: Replay, { id }: Timer): TimerState {
    const roundsLeft = ledger.roundsLeft.get(id);
    if (roundsLeft === undefined) return { status: 'idle' };
    const startedBy = ledger.startedBy.get(id) ?? null;
    return roundsLeft === FIRED ? { status: 'fired', startedBy } : { status: 'running', roundsLeft, startedBy };
}
