import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { migrateDesign } from '../../src/rules/migrations';

const journal = JSON.parse(readFileSync(new URL('../../examples/example-infiltration.json', import.meta.url), 'utf8'));

describe('saving Edge Points to the design library', () => {
    let saveEdgePointToLibrary: typeof import('../../src/foundry/design').saveEdgePointToLibrary;
    let page: {
        type: string;
        uuid: string;
        system: object;
        update: (changes: Record<string, unknown>) => Promise<unknown>;
    };
    let source: Record<string, unknown>;

    beforeEach(async () => {
        class TypeDataModel {
            constructor(readonly source: Record<string, unknown>) {}
            toObject() {
                return structuredClone(this.source);
            }
        }
        vi.stubGlobal('foundry', { abstract: { TypeDataModel }, data: { fields: {} } });
        vi.stubGlobal('game', { user: { isGM: true } });
        vi.stubGlobal('ui', { notifications: { warn: () => undefined } });
        vi.resetModules();
        const models = await import('../../src/foundry/data-models');
        ({ saveEdgePointToLibrary } = await import('../../src/foundry/design'));
        source = migrateDesign(structuredClone(journal.pages[0].system)) as Record<string, unknown>;
        const DesignModel = models.DesignPageModel as unknown as new (source: object) => object;
        page = {
            type: 'pf2e-infiltrator.design',
            uuid: 'JournalEntry.d.JournalEntryPage.p',
            system: new DesignModel(source),
            // Slow, as a remote server is: the second save must read what the first wrote.
            async update(changes) {
                await new Promise((resolve) => setTimeout(resolve, 20));
                source.edgeLibrary = changes['system.edgeLibrary'];
                return page;
            },
        };
    });
    afterEach(() => vi.unstubAllGlobals());

    const entry = () =>
        ({ pages: { find: (test: (value: typeof page) => boolean) => (test(page) ? page : undefined) } }) as never;
    const edgePoint = (name: string) => ({ name, playerText: '', gmTruth: '', kind: 'good' as const });

    it('keeps both of two quick saves', async () => {
        const ids = await Promise.all([
            saveEdgePointToLibrary(entry(), edgePoint('A Key')),
            saveEdgePointToLibrary(entry(), edgePoint('A Rope')),
        ]);
        expect(ids).toEqual(['a-key', 'a-rope']);
        expect((source.edgeLibrary as { id: string }[]).slice(-2).map(({ id }) => id)).toEqual(['a-key', 'a-rope']);
    });

    it('gives no id when the update does not land', async () => {
        page.update = async () => undefined;
        expect(await saveEdgePointToLibrary(entry(), edgePoint('A Key'))).toBeUndefined();
    });
});
