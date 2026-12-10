import * as events from '../../../src/rules/events';
import type { Party } from '../../../src/rules/party';
import { reduce } from '../../../src/rules/reducer';
import type { RunState } from '../../../src/rules/reducer/state';
import type { EventStamp, LogEvent } from '../../../src/rules/schema/events';
import type { Log } from '../../../src/rules/schema/run';
import { design } from '../helpers';

/** An event still waiting for its place in a log. */
export type Step = (stamp: EventStamp) => LogEvent;

/** A log of the steps in order, with ids `e1`, `e2` and so on. */
export function logOf(...steps: Step[]): Log {
    const log: Log = {};
    steps.forEach((step, index) => {
        const id = `e${index + 1}`;
        log[id] = step({ id, seq: index + 1, time: 1000 + index, user: 'gm' });
    });
    return log;
}

/** The same log with some events marked undone. */
export function undo(log: Log, ...ids: string[]): Log {
    return Object.fromEntries(
        Object.entries(log).map(([id, event]) => [id, ids.includes(id) ? { ...event, undone: true } : event]),
    );
}

/** A party of `size` PCs with ids `pc1`, `pc2` and so on. */
export function partyOf(size = 4, level = 5): Party {
    return {
        level,
        members: Array.from({ length: size }, (_, index) => ({ id: `pc${index + 1}`, name: `PC ${index + 1}` })),
    };
}

/** Replays the steps against a design built from `parts`. */
export function play(parts: Parameters<typeof design>[0], steps: Step[], party: Party = partyOf()): RunState {
    return reduce(design(parts), party, logOf(...steps));
}

const step =
    <Args extends unknown[]>(build: (stamp: EventStamp, ...args: Args) => LogEvent) =>
    (...args: Args): Step =>
    (stamp) =>
        build(stamp, ...args);

export const start = step(events.startEvent);
export const result = step(
    (stamp, target: string, degree: events.ResultFields['degree'], extra: Partial<events.ResultFields> = {}) =>
        events.resultEvent(stamp, { target, degree, ...extra }),
);
export const adjustIp = step(events.adjustIpEvent);
export const adjustAp = step(events.adjustApEvent);
export const adjustProgress = step(events.adjustProgressEvent);
export const markPcDone = step(events.markPcDoneEvent);
export const markObstacleOvercome = step(events.markObstacleOvercomeEvent);
export const markObjectiveComplete = step(events.markObjectiveCompleteEvent);
export const endRound = step(events.endRoundEvent);
export const clockPause = step(events.clockPauseEvent);
export const apReason = step(events.apReasonEvent);
export const jump = step(events.jumpEvent);
export const flagChange = step(events.flagChangeEvent);
export const applyOptionEffect = step(events.applyOptionEffectEvent);
export const edgePointGrant = step(events.edgePointGrantEvent);
export const edgePointHolder = step(events.edgePointHolderEvent);
export const edgePointSpend = step(events.edgePointSpendEvent);
export const edgePointReveal = step(events.edgePointRevealEvent);
export const preparationResult = step(events.preparationResultEvent);
export const extraDay = step(events.extraDayEvent);
export const complicationTriggered = step(events.complicationTriggeredEvent);
export const complicationPc = step(events.complicationPcEvent);
/** A dismissal of the complication as it waited because of `triggeredBy`, or of one triggered as the run opened. */
export const complicationDismissed = (complication: string, triggeredBy: string | null): Step =>
    step(events.complicationDismissedEvent)(complication, { active: true, triggeredBy });
export const complicationResolved = step(events.complicationResolvedEvent);
export const complicationGroupResolved = step(events.complicationGroupResolvedEvent);
export const opportunityResult = step(events.opportunityResultEvent);
export const improvisedCheck = step(events.improvisedCheckEvent);
export const improvisedResult = step(events.improvisedResultEvent);
export const improvisedCheckRemoved = step(events.improvisedCheckRemovedEvent);
export const timerStart = step(events.timerStartEvent);
/** An Apply on the timer as it had fired after `startedBy` started it. */
export const timerEffectsApplied = (timer: string, startedBy: string | null = 'e1'): Step =>
    step(events.timerEffectsAppliedEvent)(timer, { status: 'fired', startedBy });
/** A dismissal of the timer as the GM saw it. Most tests start their timer with their first event. */
export const timerDismissed = (timer: string, status: 'running' | 'fired', startedBy: string | null = 'e1'): Step =>
    step(events.timerDismissedEvent)(timer, { status, startedBy });
