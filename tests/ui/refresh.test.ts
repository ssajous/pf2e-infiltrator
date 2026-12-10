import { beforeEach, describe, expect, it, vi } from 'vitest';

const renameCardsOf = vi.fn();
const designs = new Set<object>();
const runs = new Set<object>();

vi.mock('../../src/foundry/card-names', () => ({ renameCardsOf }));
vi.mock('../../src/foundry/design', () => ({ isDesignJournal: (entry: object) => designs.has(entry) }));
vi.mock('../../src/foundry/run-store', () => ({
    isRunJournal: (entry: object) => runs.has(entry),
    designIdOfRun: () => 'design1',
}));
vi.mock('../../src/foundry/settings', () => ({ STRIP_SETTING_KEYS: [] }));
vi.mock('../../src/ui/chat/apply-button', () => ({ refreshChecksOf: vi.fn() }));
vi.mock('../../src/ui/gm-view/gm-view', () => ({ openGmViews: () => [] }));

type Handler = (...args: unknown[]) => void;
const handlers = new Map<string, Handler>();
vi.stubGlobal('Hooks', { on: (name: string, handler: Handler) => handlers.set(name, handler) });

const { registerRefresh } = await import('../../src/ui/refresh');
registerRefresh();

const runEntry = { id: 'run1', sheet: { rendered: false } };
const designEntry = { id: 'design1', sheet: { rendered: false } };
runs.add(runEntry);
designs.add(designEntry);
vi.stubGlobal('game', { journal: { filter: (test: (entry: object) => boolean) => [runEntry].filter(test) } });

const runPage = { parent: runEntry, type: 'pf2e-infiltrator.run' };
const cardPage = { parent: runEntry, type: 'pf2e-infiltrator.card' };
const update = (page: object, changed: object) => handlers.get('updateJournalEntryPage')?.(page, changed, {}, 'u1');

describe('renaming card pages after a change', () => {
    beforeEach(() => renameCardsOf.mockClear());

    it('renames after a change to the run log, an undo included', () => {
        update(runPage, { system: { log: { e2: { undone: true } } } });
        expect(renameCardsOf).toHaveBeenCalledWith(runEntry);
    });

    it('does not rename after a has-acted toggle, a card page rename or a show', () => {
        update(runPage, { system: { hasActed: ['pc1'] } });
        update(cardPage, { name: 'Get inside' });
        update(cardPage, { ownership: { u1: 2 } });
        handlers.get('createJournalEntryPage')?.(cardPage, {}, 'u1');
        expect(renameCardsOf).not.toHaveBeenCalled();
    });

    it("renames the design's runs after a design change or a re-import", () => {
        update({ parent: designEntry, type: 'pf2e-infiltrator.design' }, { system: { obstacles: [] } });
        handlers.get('updateJournalEntry')?.(designEntry, { pages: [] }, {}, 'u1');
        expect(renameCardsOf).toHaveBeenCalledTimes(2);
        expect(renameCardsOf).toHaveBeenCalledWith(runEntry);
    });
});
