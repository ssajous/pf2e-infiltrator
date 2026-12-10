import { MODULE_ID } from '../../constants';
import { format, localize } from '../i18n';
import type { ChatCard } from './cards-model';

const CARD_TEMPLATE = `modules/${MODULE_ID}/templates/chat/card.hbs`;

/** The GMs, who receive the GM cards as a whisper. */
const gmIds = (): string[] => game.users.filter((user) => user.isGM).map(({ id }) => id);

/** Card data whose values are words from a fixed list, by the part of the language file that words them. */
const WORDED_FIELDS: Record<string, string> = { degree: 'Degree', shown: 'Degree', kind: 'GmView.EdgePoints.Kind' };

const words = (data: ChatCard['data']) =>
    Object.fromEntries(
        Object.entries(data).map(([key, value]) => [
            key,
            key in WORDED_FIELDS ? localize(`${WORDED_FIELDS[key]}.${value}`) : value,
        ]),
    );

async function post(card: ChatCard): Promise<void> {
    const content = await foundry.applications.handlebars.renderTemplate(CARD_TEMPLATE, {
        audience: card.audience,
        title: format(`Chat.${card.kind}.${card.audience}`, words(card.data)),
        text: card.text,
    });
    const gm = card.audience === 'gm';
    await foundry.documents.ChatMessage.implementation.create(
        {
            content,
            speaker: { alias: localize('Chat.Speaker') },
            whisper: gm ? gmIds() : [],
            flags: { [MODULE_ID]: { card: card.kind } },
        },
        { messageMode: gm ? 'gm' : 'public' },
    );
}

/**
 * Posts an event's cards, in order. Called only by the client that appended the event, which checks that the world
 * has chat cards on; undo and replay never post, and undo does not remove a card.
 */
export async function postChatCards(cards: ChatCard[]): Promise<void> {
    for (const card of cards) await post(card);
}
