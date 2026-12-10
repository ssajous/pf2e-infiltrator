import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { migrateDesign } from '../../../src/rules/migrations';
import { reduce } from '../../../src/rules/reducer';
import { parseDesign } from '../../../src/rules/schema/design';
import {
    type Step,
    adjustAp,
    complicationResolved,
    endRound,
    logOf,
    opportunityResult,
    partyOf,
    preparationResult,
    result,
    start,
    undo,
} from './helpers';

const journal = JSON.parse(
    readFileSync(new URL('../../../examples/example-infiltration.json', import.meta.url), 'utf8'),
);
const parsed = parseDesign(migrateDesign(journal.pages[0].system));
if (!parsed.ok) throw new Error(`the example design does not parse: ${JSON.stringify(parsed.errors)}`);
const example = parsed.design;
const party = partyOf(4, 5);
const reduceLog = (log: ReturnType<typeof logOf>) => reduce(example, party, log);
const run = (...steps: Step[]) => reduceLog(logOf(...steps));

const fromChat = (pc: string, message: string) => result('wharf-door', 'success', { pc, message, source: 'chat' });

describe('one chat message applied twice', () => {
    it('gives one result: the second event is declined and changes nothing', () => {
        const once = run(start('quiet-night'), fromChat('pc1', 'msg1'));
        const twice = run(start('quiet-night'), fromChat('pc1', 'msg1'), fromChat('pc1', 'msg1'));
        expect(twice.obstacles['wharf-door']).toEqual(once.obstacles['wharf-door']);
        expect(twice.log.at(-1)).toMatchObject({ declined: true, changes: [] });
        expect(twice.log.at(-2)?.declined).toBeUndefined();
    });

    it('declines a second event of any kind that carries the message', () => {
        const state = run(
            start('quiet-night'),
            adjustAp('visible', 4),
            complicationResolved({ complication: 'curious-porter', degree: 'success', pc: 'pc1', message: 'm' }),
            opportunityResult({ opportunity: 'listen-at-the-stair', degree: 'success', message: 'm' }),
            preparationResult({ activity: 'gossip', degree: 'success', message: 'm' }),
        );
        expect(state.log.slice(-2).map(({ declined }) => declined)).toEqual([true, true]);
    });

    it('lets the message be applied again once its first event is undone', () => {
        const log = logOf(start('quiet-night'), fromChat('pc1', 'msg1'), fromChat('pc1', 'msg1'));
        const state = reduceLog(undo(log, 'e2'));
        expect(state.log.at(-1)?.declined).toBeUndefined();
        expect(state.obstacles['wharf-door'].pcs.pc1.ip).toBeGreaterThan(0);
    });

    it('keeps the claim with a first event that was itself declined, or orphaned', () => {
        const resolve = (message: string) =>
            complicationResolved({ complication: 'watch-patrol', degree: 'success', pc: 'pc1', message });
        const declinedFirst = run(
            start('quiet-night'),
            endRound(),
            endRound(),
            endRound(),
            resolve('a'),
            resolve('b'),
            fromChat('pc1', 'b'),
        );
        expect(declinedFirst.log.slice(-3).map(({ declined }) => declined ?? false)).toEqual([false, true, true]);
        const orphanFirst = run(
            start('quiet-night'),
            result('gone', 'success', { pc: 'pc1', message: 'c' }),
            fromChat('pc1', 'c'),
        );
        expect(orphanFirst.log.at(-2)?.missing).toBeDefined();
        expect(orphanFirst.log.at(-1)?.declined).toBe(true);
    });

    it('leaves events from different messages, and events from buttons, alone', () => {
        const state = run(
            start('quiet-night'),
            fromChat('pc1', 'a'),
            fromChat('pc2', 'b'),
            result('wharf-door', 'success', { pc: 'pc3' }),
        );
        expect(state.log.some(({ declined }) => declined)).toBe(false);
    });
});
