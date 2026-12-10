import { nextSequence } from '../rules/events';
import { withGrantSnapshot } from '../rules/grants';
import { NO_PARTY } from '../rules/party';
import { reduce } from '../rules/reducer';
import type { RunState } from '../rules/reducer/state';
import type { Design } from '../rules/schema/design';
import type { SchemaError } from '../rules/schema/errors';
import type { EventStamp, LogEvent } from '../rules/schema/events';
import type { Log, Run } from '../rules/schema/run';
import { type ChatCard, chatCardsFor } from './chat/cards-model';
import { postChatCards } from './chat/post';
import { syncCardNames } from './card-names';
import { RunPageModel } from './data-models';
import { type DesignProblem, readDesign } from './design';
import { PAGE_TYPES } from './page-types';
import { type PartyReading, partyActorFor, readParty } from './party';
import { mayWrite } from './permissions';
import { withActed } from './has-acted';
import { keyedQueue } from './write-queue';
import { localize } from './i18n';
import { activeRunId, chatCardsOn } from './settings';

type JournalEntry = foundry.documents.JournalEntry;
type JournalEntryPage = foundry.documents.JournalEntryPage;

type RunProblem = 'runInvalid' | DesignProblem;

/** A run as every client sees it: its stored data, what it plays against, and the state replayed from its log. */
export interface RunView {
    run: Run;
    design: Design;
    designEntry: JournalEntry;
    party: PartyReading;
    state: RunState;
}

export type RunReading = { ok: true; view: RunView } | { ok: false; problem: RunProblem; errors?: SchemaError[] };

/** The run page of a run journal, found by type. */
export function runPageOf(entry: JournalEntry): JournalEntryPage | undefined {
    return entry.pages.find(({ type }) => type === PAGE_TYPES.run);
}

export function isRunJournal(entry: JournalEntry): boolean {
    return runPageOf(entry) !== undefined;
}

/** The design journal a run journal plays, if its run can be read. */
export function designIdOfRun(runEntry: JournalEntry): string | undefined {
    const system = runPageOf(runEntry)?.system;
    if (!(system instanceof RunPageModel)) return undefined;
    const parsed = system.parsed;
    return parsed.ok ? parsed.run.designId : undefined;
}

/**
 * The run journal a call acts on: the one named, else the active run (the world setting). The keybinding and the macro
 * API both ask this. Undefined when there is no such run journal.
 */
export function runEntryOf(runId: string = activeRunId()): JournalEntry | undefined {
    const entry = game.journal.get(runId);
    return entry && isRunJournal(entry) ? entry : undefined;
}

function storedRun(runPage: JournalEntryPage): { ok: true; run: Run } | { ok: false; errors: SchemaError[] } {
    if (!(runPage.system instanceof RunPageModel)) return { ok: false, errors: [] };
    return runPage.system.parsed;
}

/**
 * The run's current state, replayed from its log against the design and the party as they are now. Every client
 * computes it for itself; nothing derived is stored.
 */
export function currentState(runPage: JournalEntryPage): RunReading {
    const stored = storedRun(runPage);
    if (!stored.ok) return { ok: false, problem: 'runInvalid', errors: stored.errors };
    const { run } = stored;
    const design = readDesign(run.designId);
    if (!design.ok) return design;
    const party = readParty(partyActorFor(run.partyId));
    const state = reduce(design.design, party.found ? party.party : NO_PARTY, run.log);
    return { ok: true, view: { run, design: design.design, designEntry: design.entry, party, state } };
}

/** What every new event carries: a fresh id, the next place in the log, the time and the user. */
export function stampFor(log: Log): EventStamp {
    return { id: foundry.utils.randomID(), seq: nextSequence(log), time: Date.now(), user: game.user.id };
}

/** Writes to one run page happen one at a time, so each stamp reads the log the write before it left. */
const writes = keyedQueue();

/**
 * Appends one event to the run's log in one update, then posts the chat cards it calls for, unless the world turned
 * them off. Only this client, the one that appended it, posts them, and only once the update has landed. `alongside`
 * holds other stored fields of the run that change with it in the same update, such as End round clearing who has
 * acted. Resolves to the event's id, or undefined when nothing was appended (not a GM, an unreadable run, an update
 * that did not land).
 */
export async function appendEvent(
    runPage: JournalEntryPage,
    build: (stamp: EventStamp) => LogEvent,
    alongside: Partial<Pick<Run, 'hasActed'>> = {},
): Promise<string | undefined> {
    if (!mayWrite()) return undefined;
    const posting = chatCardsOn();
    const appended = await writes(runPage.uuid, async () => {
        const stored = storedRun(runPage);
        if (!stored.ok) return undefined;
        const before = currentState(runPage);
        const event = snapshotGrants(before, stored.run.log, build(stampFor(stored.run.log)));
        const fields = Object.fromEntries(
            Object.entries(alongside).map(([field, value]) => [`system.${field}`, value]),
        );
        const updated = await runPage.update({ [`system.log.${event.id}`]: event, ...fields });
        if (!updated) return undefined;
        return { id: event.id, cards: posting ? cardsAfter(before, currentState(runPage), event.id) : [] };
    });
    if (!appended) return undefined;
    await postReported(appended.cards);
    await renameCards(runPage);
    return appended.id;
}

/**
 * Card pages follow what their names depend on, such as an objective's hidden heading (`syncCardNames`). The event is
 * already in the log, so a rename that fails is reported and does not make the append look failed.
 */
async function renameCards(runPage: JournalEntryPage): Promise<void> {
    const reading = currentState(runPage);
    const runEntry = runPage.parent;
    if (!reading.ok || !runEntry) return;
    await syncCardNames(runEntry, reading.view.design, reading.view.state).catch(reportRenameFailure);
}

/** A card page that could not be renamed keeps its old name until the next change; the GM is told. */
export function reportRenameFailure(error: unknown): void {
    console.error(error);
    ui.notifications.error(localize('Errors.RenameFailed'));
}

/**
 * Posts the cards of an event that is already in the log. A card that fails to post is reported, and does not make
 * the append look as if it failed.
 */
async function postReported(cards: ChatCard[]): Promise<void> {
    try {
        await postChatCards(cards);
    } catch (error) {
        console.error(error);
        ui.notifications.error(localize('Errors.ChatCardFailed'));
    }
}

/**
 * The event with the Edge Points its effects grant recorded in it, so that a held Edge Point never changes or vanishes
 * when the design is imported again (`withGrantSnapshot`, rules). Every append goes through here.
 */
function snapshotGrants(reading: RunReading, log: Log, event: LogEvent): LogEvent {
    if (!reading.ok) return event;
    const { design, party } = reading.view;
    return withGrantSnapshot(design, party.found ? party.party : NO_PARTY, log, event);
}

/** The chat cards an appended event posts: what changed between the run before it and after it. */
function cardsAfter(before: RunReading, after: RunReading, eventId: string): ChatCard[] {
    if (!before.ok || !after.ok) return [];
    const entry = after.view.state.log.find(({ event }) => event.id === eventId);
    if (!entry) return [];
    return chatCardsFor({ design: after.view.design, before: before.view.state, after: after.view.state, entry });
}

/**
 * Marks a PC as having acted this round, or not. It is not a log event (ruling of Task 2), and End round clears it.
 * The new list is worked out from the stored run inside the write queue, so a toggle never writes back a list read
 * before an earlier write (another toggle, or End round's clearing) arrived.
 */
export async function setHasActed(runPage: JournalEntryPage, pc: string, acted: boolean): Promise<void> {
    if (!mayWrite()) return;
    await writes(runPage.uuid, async () => {
        const stored = storedRun(runPage);
        if (!stored.ok) return;
        await runPage.update({ 'system.hasActed': withActed(stored.run.hasActed, pc, acted) });
    });
}

/** Undoes an event, or takes the undo back. The event stays in the log either way. */
export async function setUndone(runPage: JournalEntryPage, eventId: string, undone: boolean): Promise<void> {
    if (!mayWrite()) return;
    await writes(runPage.uuid, () => runPage.update({ [`system.log.${eventId}.undone`]: undone }));
}
