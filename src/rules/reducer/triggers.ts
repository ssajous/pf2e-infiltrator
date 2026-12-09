import { startTimer } from './timers';
import type { Replay } from './replay';

/** What an event brought about that the design may be waiting for. */
export interface Occasion {
    /** The thresholds the event reached for the first time in the run. */
    reached: string[];
}

function startTimersWaitingFor(replay: Replay, reached: string[]): void {
    for (const { id, startsWhen } of replay.design.timers) {
        if (startsWhen && reached.includes(startsWhen.threshold)) startTimer(replay, id);
    }
}

/**
 * Starts and triggers what the design ties to what just happened. It runs once, after the event has settled: nothing
 * here applies an effect, so nothing here can bring about a further occasion.
 */
export function fireTriggers(replay: Replay, occasion: Occasion): void {
    startTimersWaitingFor(replay, occasion.reached);
}
