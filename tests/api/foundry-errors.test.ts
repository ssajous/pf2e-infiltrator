import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { example } from '../ui/gm-view/helpers';
import { run } from '../ui/gm-view/helpers';
import { start } from '../rules/reducer/helpers';
import { stubLanguage } from '../ui/language-stub';

// Foundry's writes, refusing with Foundry's own error.
vi.mock('../../src/foundry/start-run', () => ({
    openPreparation: () => Promise.reject(new Error('server refused')),
    startRun: () => Promise.reject(new Error('server refused')),
}));
vi.mock('../../src/foundry/show-card', () => ({
    showCardToPlayers: () => Promise.reject(new Error('server refused')),
}));
vi.mock('../../src/foundry/design', async (original) => ({
    ...(await original<typeof import('../../src/foundry/design')>()),
    readDesign: () => ({ ok: true, design: example, entry: { id: 'design1' } }),
}));
vi.mock('../../src/foundry/run-store', async (original) => ({
    ...(await original<typeof import('../../src/foundry/run-store')>()),
    runEntryOf: () => ({ id: 'run1' }),
    runPageOf: () => ({ id: 'page1' }),
    currentState: () => ({
        ok: true,
        view: { design: example, state: run(start('quiet-night')), party: { found: false }, run: {} },
    }),
}));

describe('a call whose write Foundry refuses', () => {
    beforeEach(() => {
        class Base {}
        stubLanguage();
        const game = (globalThis as unknown as { game: object }).game;
        vi.stubGlobal('game', { ...game, user: { isGM: true }, users: { filter: () => [] } });
        vi.stubGlobal('foundry', {
            abstract: { TypeDataModel: Base },
            data: { fields: {} },
            applications: { api: { ApplicationV2: Base, DialogV2: Base, HandlebarsApplicationMixin: () => Base } },
        });
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });
    afterEach(() => vi.unstubAllGlobals());

    it('rejects with its own error, never with Foundry error: startRun and showCard', async () => {
        const { infiltratorApi } = await import('../../src/api/api');
        const api = infiltratorApi();
        await expect(api.startRun('design1')).rejects.toMatchObject({
            name: 'InfiltratorApiError',
            code: 'notAppended',
        });
        await expect(api.showCard({ kind: 'howItWorks' })).rejects.toMatchObject({
            name: 'InfiltratorApiError',
            code: 'showFailed',
        });
    });
});

describe('an argument of the wrong shape', () => {
    beforeEach(() => {
        class Base {}
        stubLanguage();
        const game = (globalThis as unknown as { game: object }).game;
        vi.stubGlobal('game', { ...game, user: { isGM: true }, users: { filter: () => [] } });
        vi.stubGlobal('foundry', {
            abstract: { TypeDataModel: Base },
            data: { fields: {} },
            applications: { api: { ApplicationV2: Base, DialogV2: Base, HandlebarsApplicationMixin: () => Base } },
        });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('is refused as badArguments before any lookup, with a message that names no [object Object]', async () => {
        const { infiltratorApi } = await import('../../src/api/api');
        const api = infiltratorApi() as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
        // An object where an id is expected, and an id where an object is expected.
        const calls: [string, unknown][] = [
            ['startRun', { design: 'nope' }],
            ['startTimer', { timer: 'nope' }],
            ['jump', ['roused']],
            ['undo', { event: 'e1' }],
            ['checkDesign', 42],
            ['estimateFeasibility', 42],
            ['addAp', 'visible'],
            ['applyResult', 'wharf-door'],
            ['grantEdgePoint', 'dock-pass'],
            ['showCard', 'obstacle'],
            ['createDesignJournal', 'design1'],
        ];
        for (const [call, argument] of calls) {
            const refusal = await api[call](argument).then(
                () => undefined,
                (error: unknown) => error as { code?: string; message?: string },
            );
            expect([call, refusal?.code]).toEqual([call, 'badArguments']);
            expect(refusal?.message).not.toContain('[object');
        }
    });
});
