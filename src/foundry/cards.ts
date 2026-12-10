import { type Card, type CardSubject, newCard, sameSubject } from '../rules/schema/card';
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

function cardPageFor(runEntry: JournalEntry, subject: CardSubject): JournalEntryPage | undefined {
    return runEntry.pages.find((page) => {
        const shown = cardOf(page);
        return page.type === PAGE_TYPES.card && shown !== undefined && sameSubject(shown, subject);
    });
}

/** Whom a card is shown to: every player, or the players chosen by user id. */
export type ShownTo = 'everyone' | string[];

export interface ShownCard {
    subject: CardSubject;
    to: ShownTo;
}

type Ownership = Record<string, number>;

/**
 * The players that observe a page. GMs see every page, and Foundry makes the GM who creates a page its owner, so they
 * are left out.
 */
const observers = (ownership: Ownership): string[] =>
    Object.entries(ownership)
        .filter(([user, level]) => user !== 'default' && level >= OBSERVER && !game.users.get(user)?.isGM)
        .map(([user]) => user);

/**
 * Whom a card page is shown to, or undefined when no player can see it. The run journal is observable by everyone,
 * so a page shown to chosen players sets its own default to none rather than inheriting.
 */
export function shownTo(page: JournalEntryPage): ShownTo | undefined {
    if (page.ownership.default >= OBSERVER) return 'everyone';
    const users = observers(page.ownership);
    return users.length > 0 ? users : undefined;
}

/** The cards of a run journal that players can see now, and whom to. */
export function shownCards(runEntry: JournalEntry): ShownCard[] {
    return [...runEntry.pages.values()].flatMap((page) => {
        const card = cardOf(page);
        const to = shownTo(page);
        return card && to ? [{ subject: card, to }] : [];
    });
}

/** The page's ownership once it is also shown to `to`. Showing to everyone covers anyone already chosen. */
function ownershipShownTo(page: JournalEntryPage | undefined, to: 'everyone' | string): Ownership {
    if (to === 'everyone' || (page && shownTo(page) === 'everyone')) return { default: OBSERVER };
    const chosen = page ? observers(page.ownership) : [];
    return Object.fromEntries([['default', NONE], ...[...chosen, to].map((user) => [user, OBSERVER])]);
}

/** Whether the users `to` names could see the page before. */
function alreadySeenBy(page: JournalEntryPage | undefined, to: 'everyone' | string): boolean {
    const before = page && shownTo(page);
    if (before === undefined) return false;
    return before === 'everyone' || (to !== 'everyone' && before.includes(to));
}

/**
 * Makes the card observable by every player, or by one more chosen player, and brings it to the front for them with
 * Foundry's own show (`Journal.show`, `client/documents/collections/journal.mjs:69`, spec section 9). The page is
 * named after what it shows as the design names it now. Resolves to whether those players could not see it before.
 */
export async function showCard(
    runEntry: JournalEntry,
    subject: CardSubject,
    name: string,
    to: 'everyone' | string,
): Promise<boolean> {
    if (!mayWrite()) return false;
    const existing = cardPageFor(runEntry, subject);
    const newlyShown = !alreadySeenBy(existing, to);
    const ownership = ownershipShownTo(existing, to);
    // An update with nothing to change resolves to nothing too, so only a needed update can fail.
    const needsUpdate = existing !== undefined && (existing.name !== name || newlyShown);
    if (existing && needsUpdate && !(await existing.update({ name, ownership: _replace(ownership) }))) return false;
    const [page] = existing
        ? [existing]
        : await runEntry.createEmbeddedDocuments('JournalEntryPage', [
              { name, type: PAGE_TYPES.card, ownership, system: newCard(subject) },
          ]);
    if (!page) return false;
    await foundry.documents.collections.Journal.show(page, { users: to === 'everyone' ? [] : [to] });
    return newlyShown;
}

/** Back to no access for players, which removes it from their journal. */
export async function hideCard(runEntry: JournalEntry, subject: CardSubject): Promise<void> {
    if (!mayWrite()) return;
    await cardPageFor(runEntry, subject)?.update({ ownership: _replace({ default: NONE }) });
}
