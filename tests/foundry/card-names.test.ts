import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { objectiveHiddenEvent } from '../../src/rules/events';
import type { CardSubject } from '../../src/rules/schema/card';
import { reduce } from '../../src/rules/reducer';
import { example, party, run } from '../ui/gm-view/helpers';
import { logOf, start, undo } from '../rules/reducer/helpers';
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
        vi.stubGlobal('game', {
            ...(globalThis as unknown as { game: object }).game,
            user: { isGM: true },
            users: { activeGM: { isSelf: true } },
        });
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

    it('names an objective card by kind again once the event that showed its heading is undone', async () => {
        const hiddenByDesign = { ...example, objectives: example.objectives.map((o) => ({ ...o, hidden: true })) };
        const { entry, updates } = runEntryWith([
            { id: 'p1', name: 'Get inside', subject: { kind: 'objective', id: 'get-inside' } },
        ]);
        const log = logOf(start('quiet-night'), (stamp) => objectiveHiddenEvent(stamp, 'get-inside', false));
        const undone = reduce(hiddenByDesign, party, undo(log, 'e2'));
        await names.syncCardNames(entry, hiddenByDesign, undone);
        expect(updates).toEqual([{ _id: 'p1', name: 'Objective' }]);
    });

    it('replays nothing for a run with no card pages', async () => {
        const { entry, updates } = runEntryWith([]);
        await names.renameCardsOf(entry);
        expect(updates).toEqual([]);
    });

    it('leaves the renaming to the active GM: another client does not even read the pages', async () => {
        let read = 0;
        const entry = {
            get pages() {
                read += 1;
                return new Map();
            },
        };
        const game = (globalThis as unknown as { game: object }).game;
        vi.stubGlobal('game', { ...game, users: { activeGM: { isSelf: false } } });
        await names.renameCardsOf(entry as never);
        expect(read).toBe(0);
        vi.stubGlobal('game', { ...game, users: { activeGM: { isSelf: true } } });
        await names.renameCardsOf(entry as never);
        expect(read).toBe(1);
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
