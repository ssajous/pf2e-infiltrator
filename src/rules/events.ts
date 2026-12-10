import type { Degree } from './schema/common';
import type { EdgePoint } from './schema/edge-points';
import type { ApPool } from './schema/effects';
import type { EventKind, EventOf, EventStamp, LogEvent } from './schema/events';
import type { Log } from './schema/run';

/**
 * What an event that acts on a timer or a complication is built from: its entry in the state the GM was looking at
 * (`RunState.timers[id]`, `RunState.complications[id]`), in the state in which the control for it is shown. The
 * state's own types narrow to these (`status === 'fired'`, `active`), so an event cannot be built from an entry
 * the GM could not have acted on. What was seen is stored, and on replay the event acts only on the same.
 */
export interface FiredTimerSeen {
    status: 'fired';
    startedBy: string | null;
}
export interface LiveTimerSeen {
    status: 'running' | 'fired';
    startedBy: string | null;
}
export interface WaitingComplicationSeen {
    active: true;
    triggeredBy: string | null;
}

// A caller in plain JavaScript can pass an entry the types refuse, one with no start. That reads here as null, the
// same as a start at the opening of the run. It is the status stored beside it (`was`) that makes replay decline
// such an event, not this.
const startOf = (seen: { startedBy?: string | null }): string | null => seen.startedBy ?? null;

/** The fields of an event that belong to its kind. */
export type Fields<Kind extends EventKind> = Omit<EventOf<Kind>, keyof EventStamp | 'undone' | 'granted' | 'kind'>;

// A field left out and a field set to `undefined` would be stored differently, so only the first form is built.
function withoutUndefined<Value extends object>(value: Value): Value {
    return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as Value;
}

function event<Kind extends EventKind>(kind: Kind, stamp: EventStamp, fields: Fields<Kind>): EventOf<Kind> {
    return { ...stamp, undone: false, kind, ...withoutUndefined(fields) } as EventOf<Kind>;
}

export const startEvent = (stamp: EventStamp, startOption?: string) => event('start', stamp, { startOption });

export interface ResultFields {
    target: string;
    degree: Degree;
    option?: string;
    pc?: string;
    source?: EventOf<'result'>['source'];
    message?: string;
}

export const resultEvent = (stamp: EventStamp, result: ResultFields) =>
    event('result', stamp, { source: 'button', ...withoutUndefined(result) });

export const adjustIpEvent = (stamp: EventStamp, adjustment: Fields<'adjustIp'>) =>
    event('adjustIp', stamp, adjustment);

export const adjustApEvent = (stamp: EventStamp, pool: ApPool, amount: number) =>
    event('adjustAp', stamp, { pool, amount });

export const adjustProgressEvent = (stamp: EventStamp, objective: string, amount: number) =>
    event('adjustProgress', stamp, { objective, amount });

export const markPcDoneEvent = (stamp: EventStamp, mark: { objective: string; pc: string; marked?: boolean }) =>
    event('markPcDone', stamp, { marked: true, ...withoutUndefined(mark) });

export const markObstacleOvercomeEvent = (stamp: EventStamp, obstacle: string, marked = true) =>
    event('markObstacleOvercome', stamp, { obstacle, marked });

export const markObjectiveCompleteEvent = (stamp: EventStamp, objective: string, marked = true) =>
    event('markObjectiveComplete', stamp, { objective, marked });

export const endRoundEvent = (stamp: EventStamp) => event('endRound', stamp, {});

export const clockPauseEvent = (stamp: EventStamp, paused: boolean) => event('clockPause', stamp, { paused });

export const apReasonEvent = (stamp: EventStamp, reason: string) => event('apReason', stamp, { reason });

/** A jump to the start of the band named, which is the band the GM's jump button showed. */
export const jumpEvent = (stamp: EventStamp, band: string) => event('jump', stamp, { band });

export const flagChangeEvent = (stamp: EventStamp, flag: string, value: boolean) =>
    event('flagChange', stamp, { flag, value });

export const objectiveHiddenEvent = (stamp: EventStamp, objective: string, hidden: boolean) =>
    event('objectiveHidden', stamp, { objective, hidden });

export const applyOptionEffectEvent = (stamp: EventStamp, target: string, option: string, pc?: string) =>
    event('applyOptionEffect', stamp, { target, option, pc });

/** A grant stores the whole Edge Point. `libraryId` only notes which library entry it was copied from. */
export const edgePointGrantEvent = (stamp: EventStamp, edgePoint: EdgePoint, libraryId?: string, holder?: string) =>
    event('edgePointGrant', stamp, { edgePoint, libraryId, holder });

/** Sets who holds a held Edge Point. With no holder it belongs to the party as a whole again. */
export const edgePointHolderEvent = (stamp: EventStamp, edgePoint: string, holder?: string) =>
    event('edgePointHolder', stamp, { edgePoint, holder });

export const edgePointSpendEvent = (stamp: EventStamp, edgePoint: string) =>
    event('edgePointSpend', stamp, { edgePoint });

export const edgePointRevealEvent = (stamp: EventStamp, edgePoint: string, to: Fields<'edgePointReveal'>['to']) =>
    event('edgePointReveal', stamp, { edgePoint, to });

export const preparationResultEvent = (stamp: EventStamp, result: Fields<'preparationResult'>) =>
    event('preparationResult', stamp, result);

export const improvisedCheckEvent = (stamp: EventStamp, fields: Fields<'improvisedCheck'>) =>
    event('improvisedCheck', stamp, fields);

export const improvisedResultEvent = (stamp: EventStamp, fields: Fields<'improvisedResult'>) =>
    event('improvisedResult', stamp, fields);

export const improvisedCheckRemovedEvent = (stamp: EventStamp, check: string) =>
    event('improvisedCheckRemoved', stamp, { check });

export const extraDayEvent = (stamp: EventStamp, extraDay: string) => event('extraDay', stamp, { extraDay });

export const complicationTriggeredEvent = (stamp: EventStamp, complication: string, pc?: string) =>
    event('complicationTriggered', stamp, { complication, pc });

/** Names the PC a waiting complication falls on. */
export const complicationPcEvent = (stamp: EventStamp, complication: string, pc: string) =>
    event('complicationPc', stamp, { complication, pc });

/** `seen` is the waiting complication's entry in the state the GM was looking at: only that trigger is dismissed. */
export const complicationDismissedEvent = (stamp: EventStamp, complication: string, seen: WaitingComplicationSeen) =>
    event('complicationDismissed', stamp, {
        complication,
        was: seen.active ? 'waiting' : 'idle',
        triggeredBy: seen.triggeredBy ?? null,
    });

/** Without a degree it applies the automatic result of a complication that has no check. */
export const complicationResolvedEvent = (stamp: EventStamp, resolution: Fields<'complicationResolved'>) =>
    event('complicationResolved', stamp, resolution);

export const complicationGroupResolvedEvent = (stamp: EventStamp, count: Fields<'complicationGroupResolved'>) =>
    event('complicationGroupResolved', stamp, count);

/** Without a degree it applies the automatic result of an opportunity that has no check. */
export const opportunityResultEvent = (stamp: EventStamp, result: Fields<'opportunityResult'>) =>
    event('opportunityResult', stamp, result);

export const timerStartEvent = (stamp: EventStamp, timer: string) => event('timerStart', stamp, { timer });

/** `seen` is the fired timer's entry in the state the GM was looking at: only that firing is applied. */
export const timerEffectsAppliedEvent = (stamp: EventStamp, timer: string, seen: FiredTimerSeen) =>
    event('timerEffectsApplied', stamp, { timer, was: seen.status, startedBy: startOf(seen) });

/** `seen` is the timer's entry in the state the GM was looking at: fired and dismissed, or running and stopped. */
export const timerDismissedEvent = (stamp: EventStamp, timer: string, seen: LiveTimerSeen) =>
    event('timerDismissed', stamp, { timer, was: seen.status, startedBy: startOf(seen) });

const FIRST_SEQUENCE = 1;

/** The sequence number for the next event appended to the log. */
export function nextSequence(log: Log): number {
    return Object.values(log).reduce((next, { seq }) => Math.max(next, seq + 1), FIRST_SEQUENCE);
}

// Every client replays the log on its own, so the order must not depend on the client's locale: ids are compared as
// plain strings.
function replayOrder(first: LogEvent, second: LogEvent): number {
    if (first.seq !== second.seq) return first.seq - second.seq;
    return first.id < second.id ? -1 : 1;
}

/** The events in the order they replay: by sequence number, then by id for two that share a number. */
export function inReplayOrder(log: Log): LogEvent[] {
    return Object.values(log).sort(replayOrder);
}
