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
import { keyedQueue } from './write-queue';

type JournalEntry = foundry.documents.JournalEntry;
type JournalEntryPage = foundry.documents.JournalEntryPage;

/** What a card page shows, or undefined for a page that is not a valid card. */
export function cardOf(page: JournalEntryPage): Card | undefined {
    if (!(page.system instanceof CardPageModel)) return undefined;
    const parsed = page.system.parsed;
    return parsed.ok ? parsed.card : undefined;
}

/** Every card page of one subject. There is one, unless an older version made more before writes were queued. */
function cardPagesFor(runEntry: JournalEntry, subject: CardSubject): JournalEntryPage[] {
    return [...runEntry.pages.values()].filter((page) => {
        const shown = cardOf(page);
        return page.type === PAGE_TYPES.card && shown !== undefined && sameSubject(shown, subject);
    });
}

const cardPageFor = (runEntry: JournalEntry, subject: CardSubject): JournalEntryPage | undefined =>
    cardPagesFor(runEntry, subject)[0];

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
const shownTo = (page: JournalEntryPage): ShownTo | undefined => shownToOf(page.ownership, ownershipContext());

/** The cards of a run journal that players can see now, and whom to: one entry for each subject. */
export function shownCards(runEntry: JournalEntry): ShownCard[] {
    const shown = [...runEntry.pages.values()].flatMap((page) => {
        const card = cardOf(page);
        const to = shownTo(page);
        return card && to ? [{ subject: card, to }] : [];
    });
    return shown.reduce<ShownCard[]>((cards, card) => {
        const same = cards.find(({ subject }) => sameSubject(subject, card.subject));
        if (!same) return [...cards, card];
        same.to = bothShownTo(same.to, card.to);
        return cards;
    }, []);
}

/** Whom two pages of one subject reach together. */
const bothShownTo = (first: ShownTo, second: ShownTo): ShownTo =>
    first === 'everyone' || second === 'everyone' ? 'everyone' : [...new Set([...first, ...second])];

/** What a show did: whether it went through, and whom it newly reached (nobody new when undefined). */
export type ShowOutcome = { shown: false } | { shown: true; reached?: ShownTo };

/**
 * Card page writes, one run journal at a time: each reads the pages and then writes, so two Shows at once (a double
 * click, or a macro showing to several players in parallel) would each find no page and create one.
 */
const cardWrites = keyedQueue();

/**
 * Makes the card observable by every player, or by more chosen players, and brings it to the front for them with
 * Foundry's own show (`Journal.show`, `client/documents/collections/journal.mjs:69`, spec section 9). The page is
 * named as given. The lookup and the write happen in one queued task per run journal.
 */
export async function showCard(
    runEntry: JournalEntry,
    subject: CardSubject,
    name: string,
    to: ShownTo,
): Promise<ShowOutcome> {
    if (!mayWrite()) return { shown: false };
    return cardWrites(runEntry.uuid, () => showNow(runEntry, subject, name, to));
}

async function showNow(runEntry: JournalEntry, subject: CardSubject, name: string, to: ShownTo): Promise<ShowOutcome> {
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

/** Back to no access for players, which removes it from their journal. Queued with the shows of the same run. */
export async function hideCard(runEntry: JournalEntry, subject: CardSubject): Promise<void> {
    if (!mayWrite()) return;
    await cardWrites(runEntry.uuid, async () => {
        // Every page of the subject: a duplicate an older version made must not stay visible.
        const hidden = hiddenOwnership(ownershipContext());
        for (const page of cardPagesFor(runEntry, subject)) await page.update({ ownership: _replace(hidden) });
    });
}
