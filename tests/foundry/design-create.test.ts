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

    it('removes a journal the import of a design file left without a design page', async () => {
        const withPage = { name: 'Heist', pages: [{ name: 'Design', type: 'pf2e-infiltrator.design', system: {} }] };
        expect(await design.importDesignFile(withPage)).toEqual({ ok: false, problem: 'pageRefused' });
        const withoutPage = { name: 'Heist', pages: [{ name: 'Notes', type: 'text' }] };
        expect(await design.importDesignFile(withoutPage)).toMatchObject({ ok: false, problem: 'pageMissing' });
        expect(deleted).toBe(2);
    });
});

describe('creating a design journal whose design breaks the schema', () => {
    let design: typeof import('../../src/foundry/design');
    let deleted = 0;

    beforeEach(async () => {
        class TypeDataModel {}
        const page: { type: string; system?: object } = { type: 'pf2e-infiltrator.design' };
        const stub = {
            id: 'j1',
            pages: { find: (test: (page: object) => boolean) => [page].find(test) },
            importFromJSON: async () => stub,
            delete: async () => {
                deleted += 1;
            },
        };
        vi.stubGlobal('game', { user: { isGM: true }, journal: { get: () => undefined } });
        vi.stubGlobal('foundry', {
            abstract: { TypeDataModel },
            data: { fields: {} },
            documents: { JournalEntry: { implementation: { create: async () => stub } } },
        });
        vi.resetModules();
        design = await import('../../src/foundry/design');
        const { DesignPageModel } = await import('../../src/foundry/data-models');
        // A design page holding nothing a design needs, as after importing a file that breaks the schema.
        page.system = Object.assign(Object.create(DesignPageModel.prototype) as object, { toObject: () => ({}) });
        deleted = 0;
    });
    afterEach(() => vi.unstubAllGlobals());

    const source = { name: 'Heist', pages: [{ name: 'Design', type: 'pf2e-infiltrator.design', system: {} }] };

    it('removes the journal for a caller that needs a design a run can start from', async () => {
        expect(await design.createDesignJournal(source)).toMatchObject({ ok: false, problem: 'invalid' });
        expect(deleted).toBe(1);
    });

    it('keeps a journal whose design breaks the schema when a design file is imported', async () => {
        expect(await design.importDesignFile(source)).toMatchObject({ ok: true, entry: { id: 'j1' } });
        expect(deleted).toBe(0);
    });
});
