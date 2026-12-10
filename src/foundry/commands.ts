// The writes a GM makes to a run, shared by the GM view's buttons and the macro API, so that each behaviour has one
// home. Each resolves to the appended event's id, or undefined when nothing was appended (`appendEvent`).
import {
    adjustApEvent,
    complicationGroupResolvedEvent,
    apReasonEvent,
    edgePointGrantEvent,
    endRoundEvent,
    complicationDismissedEvent,
    jumpEvent,
    startEvent,
    timerDismissedEvent,
    timerEffectsAppliedEvent,
} from '../rules/events';
import type { ComplicationState, TimerState } from '../rules/reducer/state';
import type { EdgePoint } from '../rules/schema/edge-points';
import type { ApPool } from '../rules/schema/effects';
import { appendEvent } from './run-store';

type JournalEntryPage = foundry.documents.JournalEntryPage;
type Appended = Promise<string | undefined>;

/** End round also clears who has acted, in the same update. */
export const endRound = (runPage: JournalEntryPage): Appended => appendEvent(runPage, endRoundEvent, { hasActed: [] });

/** A manual change to one AP pool. */
export const addAp = (runPage: JournalEntryPage, pool: ApPool, amount: number): Appended =>
    appendEvent(runPage, (stamp) => adjustApEvent(stamp, pool, amount));

/** One of the design's Awareness reasons, with its own effects. */
export const addApForReason = (runPage: JournalEntryPage, reason: string): Appended =>
    appendEvent(runPage, (stamp) => apReasonEvent(stamp, reason));

/** The jump names the band it lands on, so it lands there whatever is undone before it. */
export const jumpToBand = (runPage: JournalEntryPage, band: string): Appended =>
    appendEvent(runPage, (stamp) => jumpEvent(stamp, band));

/*
 * A dismissal or an Apply names the state the GM acted on (`seen`, from the state the GM view last drew), so that
 * replay applies it only to that state: undoing what came before it never makes it act on something else.
 */

/** Applies a fired timer's effects. Replay declines it for a timer that is not fired. */
export const applyTimer = (runPage: JournalEntryPage, timer: string): Appended =>
    appendEvent(runPage, (stamp) => timerEffectsAppliedEvent(stamp, timer));

/** Dismisses a fired timer's effects, or cancels a running timer: which, the state seen says. */
export const dismissTimer = (runPage: JournalEntryPage, timer: string, seen: TimerState): Appended =>
    appendEvent(runPage, (stamp) => timerDismissedEvent(stamp, timer, seen.status === 'running' ? 'running' : 'fired'));

/** Takes a waiting complication away, naming the trigger it was seen waiting on. */
export const dismissComplication = (
    runPage: JournalEntryPage,
    complication: string,
    seen: ComplicationState,
): Appended =>
    appendEvent(runPage, (stamp) => complicationDismissedEvent(stamp, complication, seen.triggeredBy ?? null));

/** A grant stores the whole Edge Point; `libraryId` records where it came from. */
export const grantEdgePoint = (
    runPage: JournalEntryPage,
    edgePoint: EdgePoint,
    libraryId?: string,
    holder?: string,
): Appended => appendEvent(runPage, (stamp) => edgePointGrantEvent(stamp, edgePoint, libraryId, holder));

/** Every PC rolled on a group-scored complication: `successes` of `rollers` succeeded. */
export const resolveGroup = (
    runPage: JournalEntryPage,
    complication: string,
    successes: number,
    rollers: number,
): Appended =>
    appendEvent(runPage, (stamp) => complicationGroupResolvedEvent(stamp, { complication, successes, rollers }));

/** The infiltration begins, which locks preparation (Prep done), with the start option chosen. */
export const beginInfiltration = (runPage: JournalEntryPage, startOption?: string): Appended =>
    appendEvent(runPage, (stamp) => startEvent(stamp, startOption));
