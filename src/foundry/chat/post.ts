import { MODULE_ID } from '../../constants';
import { format, localize, wordedValue } from '../i18n';
import { playersOf } from '../players';
import type { ChatCard } from './cards-model';

const CARD_TEMPLATE = `modules/${MODULE_ID}/templates/chat/card.hbs`;

/** The GMs, who receive the GM cards as a whisper. */
const gmIds = (): string[] => game.users.filter((user) => user.isGM).map(({ id }) => id);

const words = (data: ChatCard['data']) =>
    Object.fromEntries(Object.entries(data).map(([key, value]) => [key, wordedValue(key, value) ?? value]));

async function post(card: ChatCard): Promise<void> {
    const content = await foundry.applications.handlebars.renderTemplate(CARD_TEMPLATE, {
        audience: card.audience,
        title: format(`Chat.${card.kind}.${card.heading ?? card.audience}`, words(card.data)),
        text: card.text,
    });
    const chosen = card.whisper ?? (card.whisperPcs && playersOf(card.whisperPcs));
    const whisper = card.audience === 'gm' ? gmIds() : chosen && [...chosen, ...gmIds()];
    // `gm` keeps a whisper list it is given (`ChatMessage.applyMode`, `client/documents/chat-message.mjs:165`).
    await foundry.documents.ChatMessage.implementation.create(
        {
            content,
            speaker: { alias: localize('Chat.Speaker') },
            whisper: whisper ?? [],
            flags: { [MODULE_ID]: { card: card.kind } },
        },
        { messageMode: whisper ? 'gm' : 'public' },
    );
}

/**
 * Posts an event's cards, in order. Called only by the client that appended the event, which checks that the world
 * has chat cards on; undo and replay never post, and undo does not remove a card.
 */
export async function postChatCards(cards: ChatCard[]): Promise<void> {
    for (const card of cards) await post(card);
}

/**
 * Posts cards for a change that has already been made (an appended event, a card shown). A card that fails to post
 * is reported to the GM and logged, and never makes the change look as if it failed.
 */
export async function postReported(cards: ChatCard[]): Promise<void> {
    try {
        await postChatCards(cards);
    } catch (error) {
        console.error(error);
        ui.notifications.error(localize('Errors.ChatCardFailed'));
    }
}
