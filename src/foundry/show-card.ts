import type { CardSubject } from '../rules/schema/card';
import type { Design } from '../rules/schema/design';
import { showCard } from './cards';
import { complicationShownCard } from './chat/cards-model';
import { postChatCards } from './chat/post';
import { localize } from './i18n';
import { chatCardsOn } from './settings';

type JournalEntry = foundry.documents.JournalEntry;

/**
 * Shows a card to every player or to one chosen player. A complication that those players could not see before is
 * also announced in chat to them alone, unless the world turned chat cards off. Showing is not a log event, so this is
 * where that card is posted, by the GM who showed it.
 */
export async function showCardToPlayers(
    runEntry: JournalEntry,
    design: Design,
    subject: CardSubject,
    name: string,
    to: 'everyone' | string,
): Promise<void> {
    const newlyShown = await showCard(runEntry, subject, name, to);
    if (!newlyShown || subject.kind !== 'complication' || !chatCardsOn()) return;
    try {
        await postChatCards(complicationShownCard(design, subject.id, to === 'everyone' ? 'everyone' : [to]));
    } catch (error) {
        console.error(error);
        ui.notifications.error(localize('Errors.ChatCardFailed'));
    }
}
