// The writes a GM makes to a run, shared by the GM view's buttons and the macro API, so that each behaviour has one
// home. Each resolves to the appended event's id, or undefined when nothing was appended (`appendEvent`).
import {
    adjustApEvent,
    complicationGroupResolvedEvent,
    apReasonEvent,
    edgePointGrantEvent,
    endRoundEvent,
    improvisedCheckEvent,
    improvisedCheckRemovedEvent,
    improvisedResultEvent,
    type Fields,
    complicationDismissedEvent,
    jumpEvent,
    startEvent,
    timerDismissedEvent,
    timerEffectsAppliedEvent,
    timerStartEvent,
    type FiredTimerSeen,
    type LiveTimerSeen,
    type WaitingComplicationSeen,
} from '../rules/events';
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

/** Starts an idle timer by hand. Replay declines it for a timer already running or fired. */
export const startTimer = (runPage: JournalEntryPage, timer: string): Appended =>
    appendEvent(runPage, (stamp) => timerStartEvent(stamp, timer));

/** Applies a fired timer's effects: the firing seen, and no later one. */
export const applyTimer = (runPage: JournalEntryPage, timer: string, seen: FiredTimerSeen): Appended =>
    appendEvent(runPage, (stamp) => timerEffectsAppliedEvent(stamp, timer, seen));

/** Dismisses a fired timer's effects, or cancels a running timer: which, the state seen says. */
export const dismissTimer = (runPage: JournalEntryPage, timer: string, seen: LiveTimerSeen): Appended =>
    appendEvent(runPage, (stamp) => timerDismissedEvent(stamp, timer, seen));

/** Takes a waiting complication away: the trigger it was seen waiting on, and no later one. */
export const dismissComplication = (
    runPage: JournalEntryPage,
    complication: string,
    seen: WaitingComplicationSeen,
): Appended => appendEvent(runPage, (stamp) => complicationDismissedEvent(stamp, complication, seen));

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

/** Defines an improvised check, or replaces the definition under the same id (an edit). */
export const createImprovisedCheck = (runPage: JournalEntryPage, fields: Fields<'improvisedCheck'>): Appended =>
    appendEvent(runPage, (stamp) => improvisedCheckEvent(stamp, fields));

/** A result on an improvised check, for a PC when one is named. */
export const resolveImprovised = (runPage: JournalEntryPage, fields: Fields<'improvisedResult'>): Appended =>
    appendEvent(runPage, (stamp) => improvisedResultEvent(stamp, fields));

export const removeImprovisedCheck = (runPage: JournalEntryPage, check: string): Appended =>
    appendEvent(runPage, (stamp) => improvisedCheckRemovedEvent(stamp, check));
