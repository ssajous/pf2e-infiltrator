import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { namedWarningMessages } from '../../src/ui/design-messages';
import { example } from './gm-view/helpers';
import { language, stubLanguage } from './language-stub';

describe('design warnings in words', () => {
    beforeEach(() => {
        stubLanguage();
        const game = (globalThis as unknown as { game: { i18n: Record<string, unknown> } }).game;
        const has = (key: string) =>
            typeof key
                .split('.')
                .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], language) === 'string';
        vi.stubGlobal('game', { ...game, i18n: { ...game.i18n, has } });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('call an element by its name, and a threshold by its band and the AP it starts at, never by its id', () => {
        const [threshold, previous] = namedWarningMessages(example, [
            {
                code: 'thresholdOutOfOrder',
                elementId: 'uneasy-2',
                data: { from: 7, previous: 'uneasy-1', previousFrom: 4 },
            },
            { code: 'bandWithoutThreshold', elementId: 'roused', data: {} },
        ] as never);
        expect(threshold).toBe('Uneasy, from 7 AP: starts at 7, at or below Uneasy, from 4 AP (4).');
        expect(previous).toBe('Roused: the band has no threshold.');
    });
});
