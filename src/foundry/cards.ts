import { type Card, type CardSubject, newCard, sameSubject } from '../rules/schema/card';
import { CardPageModel } from './data-models';
import { PAGE_TYPES } from './page-types';
import {
    type OwnershipContext,
    type ShownTo,
    hiddenOwnership,
    newlyReached,
    ownershipShownTo,
    shownToOf,
} from './card-ownership';
import { mayWrite } from './permissions';

type JournalEntry = foundry.documents.JournalEntry;
type JournalEntryPage = foundry.documents.JournalEntryPage;

/** What a card page shows, or undefined for a page that is not a valid card. */
export function cardOf(page: JournalEntryPage): Card | undefined {
    if (!(page.system instanceof CardPageModel)) return undefined;
    const parsed = page.system.parsed;
    return parsed.ok ? parsed.card : undefined;
}

function cardPageFor(runEntry: JournalEntry, subject: CardSubject): JournalEntryPage | undefined {
    return runEntry.pages.find((page) => {
        const shown = cardOf(page);
        return page.type === PAGE_TYPES.card && shown !== undefined && sameSubject(shown, subject);
    });
}

export interface ShownCard {
    subject: CardSubject;
    to: ShownTo;
}

/** Foundry's levels and GMs, read when needed: `CONST` and the users exist only once Foundry is running. */
const ownershipContext = (): OwnershipContext => ({
    levels: { none: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE, observer: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
    isGm: (user) => game.users.get(user)?.isGM === true,
});

/** Whom a card page is shown to, or undefined when no player can see it. */
export const shownTo = (page: JournalEntryPage): ShownTo | undefined => shownToOf(page.ownership, ownershipContext());

/** The cards of a run journal that players can see now, and whom to. */
export function shownCards(runEntry: JournalEntry): ShownCard[] {
    return [...runEntry.pages.values()].flatMap((page) => {
        const card = cardOf(page);
        const to = shownTo(page);
        return card && to ? [{ subject: card, to }] : [];
    });
}

/** What a show did: whether it went through, and whom it newly reached (nobody new when undefined). */
export type ShowOutcome = { shown: false } | { shown: true; reached?: ShownTo };

/**
 * Makes the card observable by every player, or by more chosen players, and brings it to the front for them with
 * Foundry's own show (`Journal.show`, `client/documents/collections/journal.mjs:69`, spec section 9). The page is
 * named as given.
 */
export async function showCard(
    runEntry: JournalEntry,
    subject: CardSubject,
    name: string,
    to: ShownTo,
): Promise<ShowOutcome> {
    if (!mayWrite()) return { shown: false };
    const context = ownershipContext();
    const existing = cardPageFor(runEntry, subject);
    const reached = newlyReached(existing && shownTo(existing), to);
    const ownership = ownershipShownTo(existing?.ownership, to, context);
    // An update with nothing to change resolves to nothing too, so only a needed update can fail.
    const needsUpdate = existing !== undefined && (existing.name !== name || reached !== undefined);
    if (existing && needsUpdate && !(await existing.update({ name, ownership: _replace(ownership) })))
        return { shown: false };
    const [page] = existing
        ? [existing]
        : await runEntry.createEmbeddedDocuments('JournalEntryPage', [
              { name, type: PAGE_TYPES.card, ownership, system: newCard(subject) },
          ]);
    if (!page) return { shown: false };
    await foundry.documents.collections.Journal.show(page, { users: to === 'everyone' ? [] : to });
    return { shown: true, ...(reached && { reached }) };
}

/** Back to no access for players, which removes it from their journal. */
export async function hideCard(runEntry: JournalEntry, subject: CardSubject): Promise<void> {
    if (!mayWrite()) return;
    await cardPageFor(runEntry, subject)?.update({ ownership: _replace(hiddenOwnership(ownershipContext())) });
}
