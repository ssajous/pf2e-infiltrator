import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHAT_CARD_KINDS, SHOWN_CARD_KINDS } from '../../../src/foundry/chat/cards-model';

const language = JSON.parse(readFileSync(new URL('../../../public/lang/en.json', import.meta.url), 'utf8'));
const chat = language.PF2EInfiltrator.Chat;

describe('chat card words', () => {
    it('has a GM heading for every kind of card except a reveal, which goes to players (and GMs see every whisper)', () => {
        const withGm = CHAT_CARD_KINDS.filter((kind) => typeof chat[kind]?.gm === 'string');
        expect(withGm).toEqual(CHAT_CARD_KINDS.filter((kind) => kind !== 'edgePointRevealed'));
    });

    it('has a public heading for every kind of card except the threshold, which players never see', () => {
        const withPublic = CHAT_CARD_KINDS.filter((kind) => typeof chat[kind]?.public === 'string');
        expect(withPublic).toEqual(CHAT_CARD_KINDS.filter((kind) => kind !== 'thresholdCrossed'));
    });
});

describe('words of the cards posted when a card is shown', () => {
    it('has a public heading for each', () => {
        expect(SHOWN_CARD_KINDS.filter((kind) => typeof chat[kind]?.public !== 'string')).toEqual([]);
    });
});

describe('heading variants', () => {
    it('words a faked preparation result for the GM', () => {
        expect(typeof chat.preparationResult.gmFaked).toBe('string');
    });

    it('words a new round with the length of a round, for everyone and for the GM', () => {
        expect(typeof chat.roundEnded.publicWithLength).toBe('string');
        expect(typeof chat.roundEnded.gmWithLength).toBe('string');
    });
});
