import type { Degree } from './schema/common';
import type { ApPool } from './schema/effects';
import type { EventKind, EventOf, EventStamp, LogEvent, Phase } from './schema/events';
import type { Log } from './schema/run';

/** The fields of an event that belong to its kind. */
type Fields<Kind extends EventKind> = Omit<EventOf<Kind>, keyof EventStamp | 'undone' | 'kind'>;

// A field left out and a field set to `undefined` would be stored differently, so only the first form is built.
function withoutUndefined<Value extends object>(value: Value): Value {
    return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as Value;
}

function event<Kind extends EventKind>(kind: Kind, stamp: EventStamp, fields: Fields<Kind>): EventOf<Kind> {
    return { ...stamp, undone: false, kind, ...withoutUndefined(fields) } as EventOf<Kind>;
}

export const startEvent = (stamp: EventStamp, startOption?: string) => event('start', stamp, { startOption });

export const phaseChangeEvent = (stamp: EventStamp, phase: Phase) => event('phaseChange', stamp, { phase });

export interface ResultFields {
    target: string;
    degree: Degree;
    option?: string;
    pc?: string;
    source?: EventOf<'result'>['source'];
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

/** A jump to the named band, or to the next band when none is named. */
export const jumpEvent = (stamp: EventStamp, band?: string) => event('jump', stamp, { band });

export const flagChangeEvent = (stamp: EventStamp, flag: string, value: boolean) =>
    event('flagChange', stamp, { flag, value });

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
