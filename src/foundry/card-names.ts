import { elementIds } from '../rules/elements';
import { cardTitle } from '../rules/player-cards';
import type { RunState } from '../rules/reducer/state';
import { type CardSubject, isElementKind } from '../rules/schema/card';
import type { Design } from '../rules/schema/design';
import { cardOf } from './cards';
import { localize } from './i18n';
import { currentState, runPageOf } from './run-store';

type JournalEntry = foundry.documents.JournalEntry;

const hasElement = (design: Design, subject: CardSubject): boolean =>
    !isElementKind(subject.kind) || elementIds(design)[subject.kind].includes(subject.id ?? '');

/**
 * A card page's name, which players read in the journal's page list: what the rules let them know it by
 * (`cardTitle`), or the card's kind. Undefined when the design no longer has the element.
 */
export function cardPageName(design: Design, state: RunState, subject: CardSubject): string | undefined {
    if (!hasElement(design, subject)) return undefined;
    return cardTitle(design, state, subject) ?? localize(`Card.Kind.${subject.kind}`);
}

/** A card page that could not be renamed keeps its old name until the next change; the GM is told. */
function reportRenameFailure(error: unknown): void {
    console.error(error);
    ui.notifications.error(localize('Errors.RenameFailed'));
}

/**
 * Renames the run's card pages after any change to the run or its design, on one client: the active GM's. It sees
 * every change, whoever made it (an append, an undo, another GM, a re-import), and replays the run only when the run
 * has card pages. A failed rename is reported and leaves the old name until the next change.
 */
export async function renameCardsOf(runEntry: JournalEntry): Promise<void> {
    if (!game.users.activeGM?.isSelf) return;
    if (![...runEntry.pages.values()].some((page) => cardOf(page) !== undefined)) return;
    const runPage = runPageOf(runEntry);
    const reading = runPage && currentState(runPage);
    if (!reading?.ok) return;
    await syncCardNames(runEntry, reading.view.design, reading.view.state).catch(reportRenameFailure);
}

/**
 * Renames the run's card pages whose name no longer fits: an element renamed by a re-import, an objective whose
 * heading the GM hid or showed. GM only; the caller is the client that changed the run or the design.
 */
export async function syncCardNames(runEntry: JournalEntry, design: Design, state: RunState): Promise<void> {
    if (!game.user.isGM) return;
    const renames = [...runEntry.pages.values()].flatMap((page) => {
        const subject = cardOf(page);
        const name = subject && cardPageName(design, state, subject);
        return name !== undefined && name !== page.name ? [{ _id: page.id, name }] : [];
    });
    if (renames.length > 0) await runEntry.updateEmbeddedDocuments('JournalEntryPage', renames);
}
