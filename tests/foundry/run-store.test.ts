import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasActedAfter, withActed } from '../../src/foundry/has-acted';
import { adjustApEvent, endRoundEvent, resultEvent, startEvent } from '../../src/rules/events';
import { reduce } from '../../src/rules/reducer';
import type { Log } from '../../src/rules/schema/run';
import { example } from '../ui/gm-view/helpers';
import { partyOf } from '../rules/reducer/helpers';
import { readFileSync } from 'node:fs';
import { migrateDesign } from '../../src/rules/migrations';

const exampleJournal = JSON.parse(
    readFileSync(new URL('../../examples/example-infiltration.json', import.meta.url), 'utf8'),
);

describe('withActed', () => {
    it('adds a PC who acted at the end, and takes one back out', () => {
        expect(withActed(['pc1'], 'pc2', true)).toEqual(['pc1', 'pc2']);
        expect(withActed(['pc1', 'pc2'], 'pc1', false)).toEqual(['pc2']);
        expect(withActed(['pc1'], 'pc1', true)).toEqual(['pc1']);
        expect(withActed([], 'pc1', false)).toEqual([]);
    });
});

describe('hasActedAfter', () => {
    const result = resultEvent(
        { id: 'e1', seq: 1, time: 1, user: 'gm' },
        { target: 'gate', degree: 'success', pc: 'pc2' },
    );

    it('adds the PC of a result during the infiltration', () => {
        expect(hasActedAfter('infiltration', ['pc1'], result)).toEqual(['pc1', 'pc2']);
    });

    it('changes nothing in preparation, for an event with no PC, or for a PC already marked', () => {
        expect(hasActedAfter('preparation', ['pc1'], result)).toBeUndefined();
        expect(hasActedAfter('infiltration', ['pc1'], adjustApEvent(result, 'visible', 1))).toBeUndefined();
        expect(hasActedAfter('infiltration', ['pc2'], result)).toBeUndefined();
    });
});

/** The stored `system` of a run page whose updates take `ms` to come back, as a remote server's would. */
function slowRunPage(ms: number) {
    const source: Record<string, unknown> = { schemaVersion: 2, designId: 'design1', hasActed: [], log: {} };
    return {
        source,
        async apply(changes: Record<string, unknown>) {
            await new Promise((resolve) => setTimeout(resolve, ms));
            for (const [path, value] of Object.entries(changes)) {
                const [, field, key] = path.split('.');
                if (key) (source[field] as Record<string, unknown>)[key] = value;
                else source[field] = value;
            }
            return true;
        },
    };
}

describe('the run store under quick clicks', () => {
    let store: typeof import('../../src/foundry/run-store');
    let models: typeof import('../../src/foundry/data-models');

    beforeEach(async () => {
        // Just enough of Foundry for the store: a data model base that keeps its source, ids, a GM, no design.
        class TypeDataModel {
            constructor(readonly source: Record<string, unknown>) {}
            toObject() {
                return structuredClone(this.source);
            }
        }
        let next = 0;
        vi.stubGlobal('foundry', {
            abstract: { TypeDataModel },
            utils: { randomID: () => `id${++next}` },
            data: { fields: {} },
        });
        vi.stubGlobal('game', {
            user: { id: 'gm1', isGM: true },
            journal: { get: () => undefined },
            actors: { get: () => undefined, party: null },
            settings: { get: () => false },
            i18n: { localize: (key: string) => key, format: (key: string) => key },
        });
        vi.stubGlobal('ui', { notifications: { warn: () => undefined } });
        vi.resetModules();
        store = await import('../../src/foundry/run-store');
        models = await import('../../src/foundry/data-models');
    });
    afterEach(() => vi.unstubAllGlobals());

    function pageOf(fake: ReturnType<typeof slowRunPage>) {
        const system = new (models.RunPageModel as unknown as new (source: object) => object)(fake.source);
        return { uuid: 'JournalEntry.run1.JournalEntryPage.page1', system, update: fake.apply } as never;
    }

    it('resolves, never rejects, when the server refuses an update, and the next write still runs', async () => {
        const fake = slowRunPage(5);
        const refused = Object.assign(pageOf(fake) as object, {
            update: () => Promise.reject(new Error('refused')),
        }) as never;
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        await expect(store.appendEvent(refused, endRoundEvent)).resolves.toBeUndefined();
        await expect(store.setUndone(refused, 'e1', true)).resolves.toBe(false);
        await expect(store.setHasActed(refused, 'pc1', true)).resolves.toBeUndefined();
        await store.setHasActed(pageOf(fake), 'pc1', true);
        expect(fake.source.hasActed).toEqual(['pc1']);
    });

    it('keeps both of two quick has-acted toggles', async () => {
        const fake = slowRunPage(20);
        const page = pageOf(fake);
        await Promise.all([store.setHasActed(page, 'pc1', true), store.setHasActed(page, 'pc2', true)]);
        expect(fake.source.hasActed).toEqual(['pc1', 'pc2']);
    });

    it('lets End round clear who has acted, and a toggle just after it start from the cleared list', async () => {
        const fake = slowRunPage(20);
        fake.source.hasActed = ['pc1', 'pc2'];
        const page = pageOf(fake);
        await Promise.all([
            store.appendEvent(page, endRoundEvent, { hasActed: [] }),
            store.setHasActed(page, 'pc3', true),
        ]);
        expect(fake.source.hasActed).toEqual(['pc3']);
        expect(Object.values(fake.source.log as object).map(({ kind }) => kind)).toEqual(['endRound']);
    });

    it('gives two quick events their own places in the log, in click order', async () => {
        const fake = slowRunPage(20);
        const page = pageOf(fake);
        await Promise.all([store.appendEvent(page, endRoundEvent), store.appendEvent(page, endRoundEvent)]);
        const events = Object.values(fake.source.log as Record<string, { seq: number; id: string }>);
        expect(events.map(({ seq, id }) => [seq, id])).toEqual([
            [1, 'id1'],
            [2, 'id2'],
        ]);
    });

    it('gives one result with effect for two quick Applies of one chat message', async () => {
        const fake = slowRunPage(20);
        const page = pageOf(fake);
        const apply = () =>
            store.appendEvent(page, (stamp) =>
                resultEvent(stamp, {
                    target: 'wharf-door',
                    degree: 'success',
                    pc: 'pc1',
                    source: 'chat',
                    message: 'm1',
                }),
            );
        await store.appendEvent(page, (stamp) => startEvent(stamp, 'quiet-night'));
        await Promise.all([apply(), apply()]);
        const state = reduce(example, partyOf(4, 5), fake.source.log as Log);
        expect(state.log.map(({ event, declined }) => [event.kind, declined ?? false])).toEqual([
            ['start', false],
            ['result', false],
            ['result', true],
        ]);
        expect(state.obstacles['wharf-door'].pcs.pc1.ip).toBe(1);
    });
});

describe('the chat cards an append posts', () => {
    let store: typeof import('../../src/foundry/run-store');
    let models: typeof import('../../src/foundry/data-models');
    const create = vi.fn(async () => ({}));
    const notifyError = vi.fn();

    beforeEach(async () => {
        create.mockReset().mockImplementation(async () => ({}));
        notifyError.mockReset();
        class TypeDataModel {
            constructor(readonly source: Record<string, unknown>) {}
            toObject() {
                return structuredClone(this.source);
            }
        }
        let next = 0;
        vi.stubGlobal('foundry', {
            abstract: { TypeDataModel },
            utils: { randomID: () => `id${++next}` },
            data: { fields: {} },
            applications: { handlebars: { renderTemplate: async () => '<p></p>' } },
            documents: { ChatMessage: { implementation: { create } } },
        });
        vi.resetModules();
        models = await import('../../src/foundry/data-models');
        const designSource = migrateDesign(exampleJournal.pages[0].system);
        const DesignModel = models.DesignPageModel as unknown as new (source: object) => object;
        const designEntry = {
            id: 'design1',
            pages: [{ type: 'pf2e-infiltrator.design', system: new DesignModel(designSource as object) }],
        };
        vi.stubGlobal('game', {
            user: { id: 'gm1', isGM: true },
            users: { filter: () => [] },
            journal: { get: (id: string) => (id === 'design1' ? designEntry : undefined) },
            actors: { get: () => undefined, party: null },
            settings: { get: () => true },
            i18n: { localize: (key: string) => key, format: (key: string) => key },
        });
        vi.stubGlobal('ui', { notifications: { warn: () => undefined, error: notifyError } });
        store = await import('../../src/foundry/run-store');
    });
    afterEach(() => vi.unstubAllGlobals());

    function pageOf(fake: ReturnType<typeof slowRunPage>, update = fake.apply) {
        const system = new (models.RunPageModel as unknown as new (source: object) => object)(fake.source);
        return { uuid: 'JournalEntry.run1.JournalEntryPage.page1', system, update } as never;
    }

    it('posts each card of the event once, from the client that appended it', async () => {
        const page = pageOf(slowRunPage(5));
        await store.appendEvent(page, (stamp) => startEvent(stamp, 'quiet-night'));
        create.mockClear();
        await store.appendEvent(page, endRoundEvent);
        // Round 2 begins: one public card and one for the GMs.
        expect(create).toHaveBeenCalledTimes(2);
    });

    it('marks both PCs when two results are appended together', async () => {
        const fake = slowRunPage(20);
        const page = pageOf(fake);
        await store.appendEvent(page, (stamp) => startEvent(stamp, 'quiet-night'));
        const applyFor = (pc: string) =>
            store.appendEvent(page, (stamp) => resultEvent(stamp, { target: 'wharf-door', degree: 'success', pc }));
        await Promise.all([applyFor('pc1'), applyFor('pc2')]);
        expect(fake.source.hasActed).toEqual(['pc1', 'pc2']);
    });

    it('posts nothing, and gives no event id, when the update did not land', async () => {
        const fake = slowRunPage(5);
        const page = pageOf(fake, async () => undefined as never);
        expect(await store.appendEvent(page, endRoundEvent)).toBeUndefined();
        expect(create).not.toHaveBeenCalled();
    });

    it('reports a card that fails to post without failing the append', async () => {
        const fake = slowRunPage(5);
        const page = pageOf(fake);
        await store.appendEvent(page, (stamp) => startEvent(stamp, 'quiet-night'));
        create.mockRejectedValue(new Error('chat is down'));
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        await expect(store.appendEvent(page, endRoundEvent)).resolves.toEqual(expect.any(String));
        quiet.mockRestore();
        expect(Object.values(fake.source.log as object)).toHaveLength(2);
        expect(notifyError).toHaveBeenCalledWith('PF2EInfiltrator.Errors.ChatCardFailed');
    });
});
