import { thresholdStart } from '../awareness';
import { evaluateCondition } from '../conditions';
import { byKind } from '../kinds';
import type { Complication, Trigger } from '../schema/complications';
import type { LogEvent } from '../schema/events';
import { triggerComplication } from './complications';
import type { Replay } from './replay';
import { startTimer } from './timers';

/** What an event brought about that the design may be waiting for. */
interface Occasion {
    /** The event. None when the run opens. */
    event?: LogEvent;
    /** The thresholds reached for the first time in the run. */
    reached: string[];
    /** The total and the round before and after. */
    totalAp: [before: number, after: number];
    round: [before: number, after: number];
}

function startTimersWaitingFor(replay: Replay, { reached }: Occasion): void {
    for (const { id, startsWhen } of replay.design.timers) {
        if (startsWhen && reached.includes(startsWhen.threshold)) startTimer(replay, id);
    }
}

const fires = byKind<Trigger, [occasion: Occasion, replay: Replay], boolean>({
    thresholdFirstReached: ({ threshold }, { reached }) => reached.includes(threshold),
    // Every time the total comes up to the threshold from below it.
    thresholdEveryTime: ({ threshold }, { totalAp: [before, after] }, { track }) => {
        const from = thresholdStart(track, threshold);
        return from !== undefined && before < from && after >= from;
    },
    criticalFailure: ({ obstacle, option }, { event }) =>
        event?.kind === 'result' &&
        event.degree === 'criticalFailure' &&
        event.target === obstacle &&
        (option === undefined || event.option === option),
    round: ({ round }, { round: [before, after] }) => before < round && after >= round,
});

// A critical failure is one PC's doing, so the complication it triggers falls on that PC. Nothing else says whose
// a complication is.
function pcItFallsOn(fired: Trigger[], { event }: Occasion): string | undefined {
    const byFailure = fired.some(({ kind }) => kind === 'criticalFailure');
    return byFailure && event?.kind === 'result' ? event.pc : undefined;
}

// A trigger whose `onlyIf` does not hold is spent all the same: the first time a threshold is reached comes once.
function triggerIfFired(replay: Replay, complication: Complication, occasion: Occasion): void {
    const fired = complication.triggers.filter((trigger) => fires(trigger, occasion, replay));
    if (fired.length === 0) return;
    if (complication.onlyIf && !evaluateCondition(complication.onlyIf, replay.facts)) return;
    triggerComplication(replay, complication.id, pcItFallsOn(fired, occasion));
}

/**
 * Starts and triggers what the design ties to what just happened. It runs once, after the event has settled:
 * nothing here applies an effect, and no condition can read a timer or a complication, so nothing here can bring
 * about a further occasion.
 */
export function fireTriggers(replay: Replay, occasion: Occasion): void {
    startTimersWaitingFor(replay, occasion);
    for (const complication of replay.design.complications) triggerIfFired(replay, complication, occasion);
}
