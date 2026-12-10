import type { CardSubject } from '../rules/schema/card';
import type { Design } from '../rules/schema/design';
import type { ShownTo } from './card-ownership';
import { type ShowOutcome, showCard } from './cards';
import { complicationShownCard } from './chat/cards-model';
import { postChatCards } from './chat/post';
import { localize } from './i18n';
import { chatCardsOn } from './settings';

type JournalEntry = foundry.documents.JournalEntry;

/**
 * Shows a card to every player or to chosen players. A complication is also announced in chat to the players the show
 * newly reached, unless the world turned chat cards off. Showing is not a log event, so this is where that card is
 * posted, by the GM who showed it.
 */
export async function showCardToPlayers(
    runEntry: JournalEntry,
    design: Design,
    subject: CardSubject,
    name: string,
    to: ShownTo,
): Promise<ShowOutcome> {
    const outcome = await showCard(runEntry, subject, name, to);
    const reached = outcome.shown ? outcome.reached : undefined;
    if (!reached || subject.kind !== 'complication' || !chatCardsOn()) return outcome;
    try {
        await postChatCards(complicationShownCard(design, subject.id, reached));
    } catch (error) {
        console.error(error);
        ui.notifications.error(localize('Errors.ChatCardFailed'));
    }
    return outcome;
}
