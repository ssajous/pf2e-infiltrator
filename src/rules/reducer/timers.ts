import type { Timer } from '../schema/timers';
import type { Replay } from './replay';
import type { TimerState } from './state';

/** A fired timer has no rounds left and waits for the GM. */
const FIRED = 0;

/** Starts a timer the design has. One that is running, or has fired and waits for the GM, is left as it is. */
export function startTimer(replay: Replay, id: string): void {
    const { design, ledger } = replay;
    const timer = design.timers.find((candidate) => candidate.id === id);
    if (!timer || ledger.timers.has(id)) return;
    ledger.timers.set(id, timer.rounds);
    replay.changes.push({ kind: 'timerStarted', timer: id });
}

/** A round has ended: every running timer has one round less, and those with none left fire. */
export function tickTimers(replay: Replay): void {
    const { ledger } = replay;
    for (const [timer, roundsLeft] of ledger.timers) {
        if (roundsLeft === FIRED) continue;
        ledger.timers.set(timer, roundsLeft - 1);
        if (roundsLeft - 1 > FIRED) continue;
        ledger.attention.push({ kind: 'timer', id: timer });
        replay.changes.push({ kind: 'timerFired', timer });
    }
}

/** Ends a timer, running or fired, so that it can be started again. */
export function clearTimer(replay: Replay, timer: string): void {
    const { ledger } = replay;
    if (!ledger.timers.delete(timer)) return;
    ledger.attention = ledger.attention.filter((item) => !(item.kind === 'timer' && item.id === timer));
    replay.changes.push({ kind: 'timerCleared', timer });
}

/** Whether a timer has fired and still waits for the GM. */
export const hasFired = ({ ledger }: Replay, timer: string): boolean => ledger.timers.get(timer) === FIRED;

export function timerState({ ledger }: Replay, { id }: Timer): TimerState {
    const roundsLeft = ledger.timers.get(id);
    if (roundsLeft === undefined) return { status: 'idle' };
    return roundsLeft === FIRED ? { status: 'fired' } : { status: 'running', roundsLeft };
}
