import type { Card } from '../rules/schema/card';
import { CardPageModel } from './data-models';
import { PAGE_TYPES } from './page-types';

type JournalEntry = foundry.documents.JournalEntry;
type JournalEntryPage = foundry.documents.JournalEntryPage;

const { NONE, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;

/** What a card page shows, or undefined for a page that is not a valid card. */
export function cardOf(page: JournalEntryPage): Card | undefined {
    if (!(page.system instanceof CardPageModel)) return undefined;
    const parsed = page.system.parsed;
    return parsed.ok ? parsed.card : undefined;
}

const sameCard = (first: Card, second: Card): boolean => first.kind === second.kind && first.id === second.id;

export function cardPageFor(runEntry: JournalEntry, card: Card): JournalEntryPage | undefined {
    return runEntry.pages.find((page) => {
        const shown = cardOf(page);
        return page.type === PAGE_TYPES.card && shown !== undefined && sameCard(shown, card);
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
export async function showCard(runEntry: JournalEntry, card: Card, name: string): Promise<void> {
    const ownership = { default: OBSERVER };
    const existing = cardPageFor(runEntry, card);
    if (existing) await existing.update({ name, ownership: _replace(ownership) });
    const [page] = existing
        ? [existing]
        : await runEntry.createEmbeddedDocuments('JournalEntryPage', [
              { name, type: PAGE_TYPES.card, ownership, system: card },
          ]);
    if (page) await foundry.documents.collections.Journal.show(page);
}

/** Back to no access for players, which removes it from their journal. */
export async function hideCard(runEntry: JournalEntry, card: Card): Promise<void> {
    await cardPageFor(runEntry, card)?.update({ ownership: _replace({ default: NONE }) });
}
