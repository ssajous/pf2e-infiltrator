import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { objectiveHiddenEvent } from '../../src/rules/events';
import type { CardSubject } from '../../src/rules/schema/card';
import { example, run } from '../ui/gm-view/helpers';
import { start } from '../rules/reducer/helpers';
import { stubLanguage } from '../ui/language-stub';

describe('the names of card pages', () => {
    let names: typeof import('../../src/foundry/card-names');
    let models: typeof import('../../src/foundry/data-models');

    beforeEach(async () => {
        class TypeDataModel {
            constructor(readonly source: Record<string, unknown>) {}
            toObject() {
                return structuredClone(this.source);
            }
        }
        stubLanguage();
        vi.stubGlobal('game', { ...(globalThis as unknown as { game: object }).game, user: { isGM: true } });
        vi.stubGlobal('foundry', { abstract: { TypeDataModel }, data: { fields: {} } });
        vi.stubGlobal('CONST', { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, OBSERVER: 2 } });
        vi.resetModules();
        models = await import('../../src/foundry/data-models');
        names = await import('../../src/foundry/card-names');
    });
    afterEach(() => vi.unstubAllGlobals());

    function runEntryWith(pages: { id: string; name: string; subject: CardSubject }[]) {
        const CardModel = models.CardPageModel as unknown as new (source: object) => object;
        const updates: unknown[] = [];
        const entry = {
            pages: new Map(
                pages.map(({ id, name, subject }) => [
                    id,
                    {
                        id,
                        name,
                        type: 'pf2e-infiltrator.card',
                        system: new CardModel({ schemaVersion: 1, ...subject }),
                    },
                ]),
            ),
            updateEmbeddedDocuments: async (_name: string, data: unknown[]) => updates.push(...data),
        };
        return { entry: entry as never, updates };
    }

    it('renames an objective card when its heading is hidden, and an element the design renamed', async () => {
        const { entry, updates } = runEntryWith([
            { id: 'p1', name: 'Get inside', subject: { kind: 'objective', id: 'get-inside' } },
            { id: 'p2', name: 'Old Door Name', subject: { kind: 'obstacle', id: 'wharf-door' } },
            { id: 'p3', name: 'Preparation', subject: { kind: 'preparation' } },
        ]);
        const hidden = run(start('quiet-night'), (stamp) => objectiveHiddenEvent(stamp, 'get-inside', true));
        await names.syncCardNames(entry, example, hidden);
        expect(updates).toEqual([
            { _id: 'p1', name: 'Objective' },
            { _id: 'p2', name: 'The Wharf Door' },
        ]);
    });

    it('writes nothing when every name fits, and names nothing the design lacks', async () => {
        const { entry, updates } = runEntryWith([
            { id: 'p1', name: 'Get inside', subject: { kind: 'objective', id: 'get-inside' } },
            { id: 'p2', name: 'Gone', subject: { kind: 'obstacle', id: 'gone' } },
        ]);
        await names.syncCardNames(entry, example, run(start('quiet-night')));
        expect(updates).toEqual([]);
        expect(names.cardPageName(example, run(), { kind: 'howItWorks' })).toBe('How Infiltration Works');
    });
});
