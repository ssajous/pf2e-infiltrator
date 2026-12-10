import { afterEach, describe, expect, it, vi } from 'vitest';
import { pcsPlayedBy, playersOf } from '../../src/foundry/players';

const user = (id: string, isGM: boolean, character?: string) => ({
    id,
    isGM,
    character: character ? { id: character } : null,
});

describe('who plays a PC', () => {
    afterEach(() => vi.unstubAllGlobals());

    it("is a user's assigned character, for cards and whispers alike", () => {
        const asha = user('u1', false, 'pc1');
        expect(pcsPlayedBy(asha as never)).toEqual(['pc1']);
        expect(pcsPlayedBy(user('u3', false) as never)).toEqual([]);
        vi.stubGlobal('game', { users: [asha, user('u2', false, 'pc2'), user('gm', true, 'pc1'), user('u3', false)] });
        expect(playersOf(['pc1'])).toEqual(['u1']);
        expect(playersOf(['pc1', 'pc2'])).toEqual(['u1', 'u2']);
    });
});
