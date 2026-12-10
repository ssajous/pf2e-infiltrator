import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withActed } from '../../src/foundry/has-acted';
import { endRoundEvent, resultEvent, startEvent } from '../../src/rules/events';
import { reduce } from '../../src/rules/reducer';
import type { Log } from '../../src/rules/schema/run';
import { example } from '../ui/gm-view/helpers';
import { partyOf } from '../rules/reducer/helpers';

describe('withActed', () => {
    it('adds a PC who acted at the end, and takes one back out', () => {
        expect(withActed(['pc1'], 'pc2', true)).toEqual(['pc1', 'pc2']);
        expect(withActed(['pc1', 'pc2'], 'pc1', false)).toEqual(['pc2']);
        expect(withActed(['pc1'], 'pc1', true)).toEqual(['pc1']);
        expect(withActed([], 'pc1', false)).toEqual([]);
    });
});

/** The stored `system` of a run page whose updates take `ms` to come back, as a remote server's would. */
function slowRunPage(ms: number) {
    const source: Record<string, unknown> = { schemaVersion: 1, designId: 'design1', hasActed: [], log: {} };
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
