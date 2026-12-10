import { type Card, type CardSubject, newCard } from '../rules/schema/card';
import { CardPageModel } from './data-models';
import { PAGE_TYPES } from './page-types';
import { mayWrite } from './permissions';

type JournalEntry = foundry.documents.JournalEntry;
type JournalEntryPage = foundry.documents.JournalEntryPage;

const { NONE, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;

/** What a card page shows, or undefined for a page that is not a valid card. */
export function cardOf(page: JournalEntryPage): Card | undefined {
    if (!(page.system instanceof CardPageModel)) return undefined;
    const parsed = page.system.parsed;
    return parsed.ok ? parsed.card : undefined;
}

const sameSubject = (first: CardSubject, second: CardSubject): boolean =>
    first.kind === second.kind && first.id === second.id;

function cardPageFor(runEntry: JournalEntry, subject: CardSubject): JournalEntryPage | undefined {
    return runEntry.pages.find((page) => {
        const shown = cardOf(page);
        return page.type === PAGE_TYPES.card && shown !== undefined && sameSubject(shown, subject);
    });
}

/** Shown to players: every player observes it. Per-player showing arrives later. */
export function isShown(page: JournalEntryPage): boolean {
    return page.ownership.default >= OBSERVER;
}

/** The cards of a run journal that players can see now. */
export function shownCards(runEntry: JournalEntry): Card[] {
    return runEntry.pages.filter(isShown).flatMap((page) => cardOf(page) ?? []);
}

/**
 * Makes the card observable by every player and brings it to the front with Foundry's own show (spec section 9). The
 * page is named after the element as the design names it now, so a renamed element is shown by its new name.
 */
export async function showCard(runEntry: JournalEntry, subject: CardSubject, name: string): Promise<void> {
    if (!mayWrite()) return;
    const ownership = { default: OBSERVER };
    const existing = cardPageFor(runEntry, subject);
    // An update with nothing to change resolves to nothing too, so only a needed update can fail.
    const needsUpdate = existing !== undefined && (existing.name !== name || !isShown(existing));
    if (existing && needsUpdate && !(await existing.update({ name, ownership: _replace(ownership) }))) return;
    const [page] = existing
        ? [existing]
        : await runEntry.createEmbeddedDocuments('JournalEntryPage', [
              { name, type: PAGE_TYPES.card, ownership, system: newCard(subject) },
          ]);
    if (page) await foundry.documents.collections.Journal.show(page);
}

/** Back to no access for players, which removes it from their journal. */
export async function hideCard(runEntry: JournalEntry, subject: CardSubject): Promise<void> {
    if (!mayWrite()) return;
    await cardPageFor(runEntry, subject)?.update({ ownership: _replace({ default: NONE }) });
}
