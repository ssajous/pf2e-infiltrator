import type { Change, LogEntry, RecordedWhile } from '../../../rules/reducer/state';
import type { EventKind } from '../../../rules/schema/events';
import { type Worded, worded } from './details';
import type { GmViewInput } from './input';
import { nameLookup } from './names';
import { appliedResultTexts } from './results';

interface LogRow {
    id: string;
    kind: EventKind;
    round: number;
    undone: boolean;
    /** The event points at an id the design no longer has, so it had no effect. */
    orphaned: boolean;
    /** The run gave the event nothing to do, so it had no effect. */
    declined: boolean;
    /** What stood against the result when it was recorded (it applied all the same). */
    recordedWhile?: RecordedWhile;
    event: Worded;
    /** What the event really did, after caps and the floor. Empty for an undone or orphaned event. */
    changes: Worded[];
    /** The texts of the result it applied, for the GM: what it means in the fiction. */
    result?: { gmText: string; playerText: string };
}

interface LogModel {
    /** Every event, newest first, undone ones included, so that each can be undone or taken back. */
    entries: LogRow[];
    /** What already held when the run opened. No event caused it, so nothing undoes it. */
    opening: Worded[];
}

const withResult = (result: LogRow['result']) => (result ? { result } : {});

export function logModel(input: GmViewInput): LogModel {
    const name = nameLookup(input);
    const entries = input.state.log
        .map((entry: LogEntry) => ({
            id: entry.event.id,
            kind: entry.event.kind,
            round: entry.round,
            undone: entry.event.undone,
            orphaned: entry.missing !== undefined,
            declined: entry.declined === true,
            ...(entry.recordedWhile && { recordedWhile: entry.recordedWhile }),
            event: worded(entry.event, name),
            changes: entry.changes.map((change: Change) => worded(change, name)),
            ...withResult(appliedResultTexts(input.design, entry)),
        }))
        .reverse();
    return { entries, opening: input.state.opening.map((change) => worded(change, name)) };
}

interface ReminderRow {
    text: string;
    /** The round of the event that carried it. Absent for one that held when the run opened. */
    round?: number;
}

const isReminder = (change: Change): change is Extract<Change, { kind: 'bonusNote' | 'encounterNote' }> =>
    change.kind === 'bonusNote' || change.kind === 'encounterNote';

/** How many reminders the GM view keeps in sight. Older ones stay readable in the log. */
const REMINDERS_SHOWN = 5;

/** The latest reminders (bonus and penalty notes, encounter notes) from live events, newest first. */
export function remindersModel({ state }: GmViewInput): ReminderRow[] {
    const fromEvents = state.log.flatMap(({ event, round, changes }) =>
        event.undone ? [] : changes.filter(isReminder).map(({ text }): ReminderRow => ({ text, round })),
    );
    const atOpening = state.opening.filter(isReminder).map(({ text }): ReminderRow => ({ text }));
    return [...atOpening, ...fromEvents].reverse().slice(0, REMINDERS_SHOWN);
}
