import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('creating a design journal that Foundry refused part of', () => {
    let design: typeof import('../../src/foundry/design');
    let deleted = 0;

    beforeEach(async () => {
        class TypeDataModel {}
        // A stub whose import left no page at all, as when Foundry's own check refused the design page.
        const stub = {
            id: 'j1',
            pages: { find: () => undefined },
            importFromJSON: async () => stub,
            delete: async () => {
                deleted += 1;
            },
        };
        deleted = 0;
        vi.stubGlobal('game', { user: { isGM: true }, journal: { get: () => stub } });
        vi.stubGlobal('foundry', {
            abstract: { TypeDataModel },
            data: { fields: {} },
            documents: { JournalEntry: { implementation: { create: async () => stub } } },
        });
        vi.resetModules();
        design = await import('../../src/foundry/design');
    });
    afterEach(() => vi.unstubAllGlobals());

    it('names the refusal when the source had a design page, and a missing page when it had none', async () => {
        const withPage = { name: 'Heist', pages: [{ name: 'Design', type: 'pf2e-infiltrator.design', system: {} }] };
        expect(await design.createDesignJournal(withPage)).toEqual({ ok: false, problem: 'pageRefused' });
        const withoutPage = { name: 'Heist', pages: [{ name: 'Notes', type: 'text' }] };
        expect(await design.createDesignJournal(withoutPage)).toMatchObject({ ok: false, problem: 'pageMissing' });
        expect(deleted).toBe(2);
    });
});
