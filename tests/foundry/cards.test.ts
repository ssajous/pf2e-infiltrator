import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { example } from '../ui/gm-view/helpers';
import { stubLanguage } from '../ui/language-stub';

const { posted } = vi.hoisted(() => ({ posted: vi.fn() }));
vi.mock('../../src/foundry/chat/post', () => ({ postReported: posted }));
vi.mock('../../src/foundry/settings', () => ({ chatCardsOn: () => true }));

/** A journal's pages, with the `find` of Foundry's collection. */
class PageMap extends Map<string, Record<string, unknown>> {
    find(test: (page: Record<string, unknown>) => boolean) {
        return [...this.values()].find(test);
    }
}

/** Foundry's writes, answered after a delay as a remote server's would be. */
const slowly = <Value>(value: Value) => new Promise<Value>((resolve) => setTimeout(() => resolve(value), 20));

describe('showing a card twice at once', () => {
    let showing: typeof import('../../src/foundry/show-card');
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
            users: { get: (id: string) => ({ isGM: id === 'gm' }) },
        });
        vi.stubGlobal('foundry', {
            abstract: { TypeDataModel },
            data: { fields: {} },
            documents: { collections: { Journal: { show: vi.fn() } } },
        });
        vi.stubGlobal('CONST', { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, OBSERVER: 2 } });
        vi.stubGlobal('_replace', (value: unknown) => value);
        vi.resetModules();
        posted.mockClear();
        models = await import('../../src/foundry/data-models');
        showing = await import('../../src/foundry/show-card');
    });
    afterEach(() => vi.unstubAllGlobals());

    /** A run journal whose page writes arrive late. */
    function slowRunEntry() {
        const CardModel = models.CardPageModel as unknown as new (source: object) => object;
        const pages = new PageMap();
        const entry = {
            uuid: 'JournalEntry.run1',
            pages,
            async createEmbeddedDocuments(_name: string, data: Record<string, unknown>[]) {
                const made = data.map((source, index) => {
                    const page: Record<string, unknown> = {
                        ...source,
                        id: `p${pages.size + index + 1}`,
                        system: new CardModel(source.system as object),
                        async update(changes: Record<string, unknown>) {
                            Object.assign(page, changes);
                            return slowly(page);
                        },
                    };
                    return page;
                });
                const created = await slowly(made);
                for (const page of created) pages.set(page.id as string, page);
                return created;
            },
        };
        return entry;
    }

    it('makes one card page and posts one chat card for a complication shown twice', async () => {
        const entry = slowRunEntry();
        const subject = { kind: 'complication' as const, id: 'curious-porter' };
        const show = () => showing.showCardToPlayers(entry as never, example, subject, 'A Curious Porter', 'everyone');
        const outcomes = await Promise.all([show(), show()]);
        expect(entry.pages.size).toBe(1);
        expect(posted).toHaveBeenCalledTimes(1);
        expect(outcomes.map((outcome) => outcome.shown && outcome.reached)).toEqual(['everyone', undefined]);
    });

    it('hides every page of a subject, and lists a subject once, even with pages from before the queue', async () => {
        const entry = slowRunEntry();
        const subject = { kind: 'obstacle' as const, id: 'wharf-door' };
        const cards = await import('../../src/foundry/cards');
        // Two pages of one subject, as an older version could leave them: one to everyone, one to a player.
        await entry.createEmbeddedDocuments('JournalEntryPage', [
            {
                name: 'A',
                type: 'pf2e-infiltrator.card',
                ownership: { default: 2 },
                system: { schemaVersion: 1, ...subject },
            },
            {
                name: 'B',
                type: 'pf2e-infiltrator.card',
                ownership: { default: 0, u1: 2 },
                system: { schemaVersion: 1, ...subject },
            },
        ]);
        expect(cards.shownCards(entry as never)).toEqual([
            { subject: expect.objectContaining(subject), to: 'everyone' },
        ]);
        await cards.hideCard(entry as never, subject);
        expect([...entry.pages.values()].map(({ ownership }) => ownership)).toEqual([{ default: 0 }, { default: 0 }]);
        expect(cards.shownCards(entry as never)).toEqual([]);
    });
});
