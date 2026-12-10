import { isDesignJournal } from '../foundry/design';
import { PAGE_TYPES } from '../foundry/page-types';
import { designIdOfRun, isRunJournal } from '../foundry/run-store';
import { renameCardsOf } from '../foundry/card-names';
import { changesParty } from '../foundry/party-changes';
import { STRIP_SETTING_KEYS } from '../foundry/settings';
import { refreshChecksOf } from './chat/apply-button';
import { openGmViews } from './gm-view/gm-view';

type JournalEntry = foundry.documents.JournalEntry;
type JournalEntryPage = foundry.documents.JournalEntryPage;

/** Run journals whose players' cards and GM views draw on this design. */
export const runsOf = (designEntry: JournalEntry): JournalEntry[] =>
    game.journal.filter((entry) => isRunJournal(entry) && designIdOfRun(entry) === designEntry.id);

function rerender(app: foundry.applications.api.ApplicationV2): void {
    if (app.rendered) void app.render();
}

/**
 * Whether a page update can change what a card page is named: a change to a design, or to a run page's log (an
 * append or an undo). Not a card page's own rename, a has-acted toggle or a show's ownership write.
 */
export function namesMayChange(page: JournalEntryPage, changed: object): boolean {
    if (page.parent && isDesignJournal(page.parent)) return true;
    if (page.type !== PAGE_TYPES.run || !('system' in changed)) return false;
    const { system } = changed;
    return typeof system === 'object' && system !== null && 'log' in system;
}

/**
 * Re-renders what draws on a changed journal. A run journal's own sheet already re-renders when one of its pages
 * changes (`client/documents/abstract/client-document.mjs:669`), so only GM views need telling about a run. A design
 * change, a re-import included, reaches the sheets of the runs that play it, where players see its cards.
 */
function journalChanged(entry: JournalEntry | null, cardNamesMayChange = false): void {
    if (!entry) return;
    const runs = isDesignJournal(entry) ? runsOf(entry) : [];
    runs.forEach((run) => rerender(run.sheet));
    const affected = new Set([entry.id, ...runs.map(({ id }) => id)]);
    // A check message's Apply button reads the run's log and design, so it follows them too.
    if (isRunJournal(entry)) refreshChecksOf(entry.id);
    runs.forEach((run) => refreshChecksOf(run.id));
    // Card pages follow the run's log and its design: an append, an undo, a re-import. One GM renames them for
    // everyone, and only after a change that can alter a name.
    if (cardNamesMayChange) (isRunJournal(entry) ? [entry] : runs).forEach((run) => void renameCardsOf(run));
    openGmViews()
        .filter(({ runId }) => affected.has(runId))
        .forEach(rerender);
}

/**
 * A deleted run closes its GM view and takes the Apply buttons off its messages. A deleted design leaves its runs' GM views and cards showing that it is
 * missing. The entry still holds its pages here, so what it was can be told.
 */
function journalDeleted(entry: JournalEntry): void {
    if (!isRunJournal(entry)) return journalChanged(entry);
    openGmViews()
        .filter(({ runId }) => runId === entry.id)
        .forEach((view) => void view.close());
    // Its check messages lose their Apply buttons: there is no run left to apply to.
    refreshChecksOf(entry.id);
}

/** The party drives every run: its PCs, its size and its level. Apply reads who is in the party too. */
function partyChanged(): void {
    const runs = game.journal.filter(isRunJournal);
    runs.forEach((run) => rerender(run.sheet));
    runs.forEach((run) => refreshChecksOf(run.id));
    openGmViews().forEach(rerender);
}

const PARTY_ACTOR_TYPES = new Set(['party', 'character']);

/** Keeps every client's GM views and cards in step with the documents they are drawn from. */
export function registerRefresh(): void {
    Hooks.on('updateJournalEntryPage', (page, changed) => journalChanged(page.parent, namesMayChange(page, changed)));
    const pageAddedOrRemoved = (page: JournalEntryPage) =>
        journalChanged(page.parent, page.parent !== null && isDesignJournal(page.parent));
    Hooks.on('createJournalEntryPage', pageAddedOrRemoved);
    Hooks.on('deleteJournalEntryPage', pageAddedOrRemoved);
    // An import replaces every page and fires only this hook (`client/data/client-backend.mjs:337`).
    Hooks.on('updateJournalEntry', (entry, changed) => {
        if ('pages' in changed) journalChanged(entry, true);
    });
    Hooks.on('deleteJournalEntry', journalDeleted);
    Hooks.on('updateActor', (actor, changed) => {
        if (changesParty(actor.type, changed)) partyChanged();
    });
    Hooks.on('deleteActor', (actor) => {
        if (PARTY_ACTOR_TYPES.has(actor.type)) partyChanged();
    });
    // A run plays the active party when the party it started with is gone, so a change of active party matters to
    // those runs. pf2e keeps it in this world setting (`src/module/system/settings/index.ts` in pf2e 8.7.0).
    // The status strip settings change what every card draws.
    const settingChanged = (setting: foundry.documents.Setting) => {
        if (setting.key === 'pf2e.activeParty') partyChanged();
        if (STRIP_SETTING_KEYS.includes(setting.key))
            game.journal.filter(isRunJournal).forEach((run) => rerender(run.sheet));
    };
    Hooks.on('createSetting', settingChanged);
    Hooks.on('updateSetting', settingChanged);
}
