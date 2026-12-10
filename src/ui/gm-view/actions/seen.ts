// What a timer or complication control was drawn with, read back from the control itself, so that the event a click
// builds names the state the GM saw then: never the state of a later render that left the control on screen. A
// start or trigger of '' is the opening of the run; an attribute that is missing means the control cannot say.
import type { FiredTimerSeen, LiveTimerSeen, WaitingComplicationSeen } from '../../../rules/events';

type Data = Readonly<Record<string, string | undefined>>;

/** `data-started-by` or `data-triggered-by`: '' for the opening of the run. */
const eventOrOpening = (value: string | undefined): string | null | undefined =>
    value === undefined ? undefined : value === '' ? null : value;

/** A fired timer's Apply: drawn with `data-status="fired"` and its start. */
export function firedTimerSeen(data: Data): FiredTimerSeen | undefined {
    const startedBy = eventOrOpening(data.startedBy);
    return data.status === 'fired' && startedBy !== undefined ? { status: 'fired', startedBy } : undefined;
}

/** A timer's Dismiss or Cancel: drawn with its status, running or fired, and its start. */
export function liveTimerSeen(data: Data): LiveTimerSeen | undefined {
    const startedBy = eventOrOpening(data.startedBy);
    if (startedBy === undefined) return undefined;
    return data.status === 'running' || data.status === 'fired' ? { status: data.status, startedBy } : undefined;
}

/** A waiting complication's Dismiss: drawn with the trigger it waits on. */
export function waitingComplicationSeen(data: Data): WaitingComplicationSeen | undefined {
    const triggeredBy = eventOrOpening(data.triggeredBy);
    return triggeredBy === undefined ? undefined : { active: true, triggeredBy };
}
