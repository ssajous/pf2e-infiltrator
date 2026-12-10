import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubLanguage } from '../ui/language-stub';

const { begin, active } = vi.hoisted(() => ({ begin: vi.fn(), active: { id: 'run0' } }));
vi.mock('../../src/foundry/commands', () => ({ beginInfiltration: begin }));
vi.mock('../../src/foundry/run-store', () => ({ runPageOf: () => ({ id: 'page' }) }));
vi.mock('../../src/foundry/settings', () => ({
    activeRunId: () => active.id,
    setActiveRun: async (id: string) => {
        active.id = id;
    },
}));

const slowly = <Value>(value: Value) => new Promise<Value>((resolve) => setTimeout(() => resolve(value), 20));

describe('Start run', () => {
    let startRun: typeof import('../../src/foundry/start-run').startRun;
    const created: { id: string; deleted: boolean }[] = [];

    beforeEach(async () => {
        stubLanguage();
        vi.stubGlobal('game', {
            ...(globalThis as unknown as { game: object }).game,
            user: { isGM: true },
            journal: { map: () => [] },
            actors: { party: null },
        });
        vi.stubGlobal('CONST', { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, OBSERVER: 2 } });
        vi.stubGlobal('foundry', {
            documents: {
                JournalEntry: {
                    implementation: {
                        create: () => {
                            const entry = {
                                id: `run${created.length + 1}`,
                                deleted: false,
                                async delete() {
                                    entry.deleted = true;
                                },
                            };
                            created.push(entry);
                            return slowly(entry);
                        },
                    },
                },
            },
        });
        created.length = 0;
        active.id = 'run0';
        begin.mockReset();
        vi.resetModules();
        ({ startRun } = await import('../../src/foundry/start-run'));
    });
    afterEach(() => vi.unstubAllGlobals());

    const design = { id: 'design1', name: 'Heist', folder: null } as never;

    it('makes one run for a double click', async () => {
        begin.mockResolvedValue('e1');
        const [first, second] = await Promise.all([startRun(design), startRun(design)]);
        expect(created).toHaveLength(1);
        expect(first).toBe(created[0]);
        expect(second).toBeUndefined();
    });

    it('makes one run for a second click that comes after the journal exists but before the start lands', async () => {
        // The start lands late; the second click is fired once the first journal has been made.
        let landStart: (id: string) => void = () => undefined;
        begin.mockImplementation(() => new Promise<string>((resolve) => (landStart = resolve)));
        const first = startRun(design);
        // The journal exists and its start has been sent, not landed.
        await vi.waitFor(() => expect(begin).toHaveBeenCalled());
        const second = await startRun(design);
        landStart('e1');
        expect(await first).toBe(created[0]);
        expect(second).toBeUndefined();
        expect(created).toHaveLength(1);
    });

    it('removes a run whose start did not land, and keeps the active run it had', async () => {
        begin.mockResolvedValue(undefined);
        expect(await startRun(design)).toBeUndefined();
        expect(created.map(({ deleted }) => deleted)).toEqual([true]);
        expect(active.id).toBe('run0');
    });
});
