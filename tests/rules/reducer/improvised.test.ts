import { describe, expect, it } from 'vitest';
import { CORE_RESULTS } from '../../../src/rules/core-results';
import { reduce } from '../../../src/rules/reducer';
import { design as designOf, twoOptions } from '../helpers';
import {
    improvisedCheck,
    improvisedCheckRemoved,
    improvisedResult,
    logOf,
    partyOf,
    play,
    result,
    undo,
} from './helpers';

const bands = [
    { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
    { id: 'uneasy', name: 'Uneasy', thresholds: [{ id: 'uneasy-3', from: 3 }] },
];
const parts = {
    awareness: { failAt: 20, bands },
    obstacles: [{ id: 'gate', name: 'Gate', scope: 'group' as const, ip: 9, options: twoOptions() }],
    objectives: [
        { id: 'heist', name: 'Heist', obstacles: ['gate'], completion: { kind: 'ipTarget' as const, target: 9 } },
    ],
};
const define = (objective = 'heist') =>
    improvisedCheck({ check: 'check', name: 'Charm the guard', objective, effects: CORE_RESULTS });
const roll = (degree: 'success' | 'criticalSuccess' | 'failure' | 'criticalFailure', check = 'check') =>
    improvisedResult({ check, degree });
const withIp = (ip: number) => ({ ...CORE_RESULTS, success: { ip, ap: 0 } });

describe('an improvised check', () => {
    it("a success adds its IP to the objective's off-card progress", () => {
        const state = play(parts, [define(), roll('success'), roll('criticalSuccess')]);
        expect(state.objectives.heist.offCard).toBe(3);
    });

    it('a failure adds visible AP as an obstacle failure does', () => {
        const improvised = play(parts, [define(), roll('failure'), roll('criticalFailure')]);
        expect(improvised.ap).toMatchObject({ visible: 3, hidden: 0 });
        const onObstacle = play(parts, [result('gate', 'failure'), result('gate', 'criticalFailure')]);
        expect(improvised.awareness.threshold).toBe('uneasy-3');
        expect(improvised.awareness.threshold).toBe(onObstacle.awareness.threshold);
    });

    it('a tally-only check adds no IP', () => {
        const state = play(parts, [
            improvisedCheck({ check: 'check', name: 'Chat', effects: CORE_RESULTS }),
            roll('success'),
        ]);
        expect(Object.values(state.objectives).map(({ offCard }) => offCard)).toEqual([0]);
        expect(state.improvised[0].tally.success).toBe(1);
    });

    it('a later edit does not change earlier results', () => {
        const state = play(parts, [
            define(),
            roll('success'),
            improvisedCheck({ check: 'check', name: 'Redone', objective: 'heist', effects: withIp(3) }),
            roll('success'),
        ]);
        expect(state.objectives.heist.offCard).toBe(4);
        expect(state.improvised).toHaveLength(1);
        expect(state.improvised[0]).toMatchObject({ name: 'Redone', tally: { success: 2 } });
    });

    it('results on a removed check are declined, earlier results stand', () => {
        const state = play(parts, [define(), roll('success'), improvisedCheckRemoved('check'), roll('success')]);
        expect(state.objectives.heist.offCard).toBe(1);
        expect(state.log.at(-1)?.declined).toBe(true);
        expect(state.improvised[0].removed).toBe(true);
    });

    it('a definition after a removal brings the check back, and it takes results again', () => {
        const state = play(parts, [define(), improvisedCheckRemoved('check'), define(), roll('success')]);
        expect(state.improvised[0].removed).toBe(false);
        expect(state.log.at(-1)?.declined).toBeUndefined();
        expect(state.objectives.heist.offCard).toBe(1);
    });

    it('a result on, or a removal of, a check never defined is declined and changes nothing', () => {
        const state = play(parts, [roll('success', 'never'), improvisedCheckRemoved('never')]);
        expect(state.log.map(({ declined }) => declined)).toEqual([true, true]);
        expect(state.improvised).toEqual([]);
        expect(state.objectives.heist.offCard).toBe(0);
    });

    it('a second removal of the same check is declined', () => {
        const state = play(parts, [define(), improvisedCheckRemoved('check'), improvisedCheckRemoved('check')]);
        expect(state.log.map(({ declined }) => declined)).toEqual([undefined, undefined, true]);
        expect(state.improvised[0].removed).toBe(true);
    });

    it('undoing the definition declines its results', () => {
        const log = logOf(define(), roll('success'));
        const design = designOf(parts);
        expect(reduce(design, partyOf(), log).improvised[0].tally.success).toBe(1);
        const undone = reduce(design, partyOf(), undo(log, 'e1'));
        expect(undone.log[1].declined).toBe(true);
        expect(undone.improvised).toEqual([]);
    });

    it('a check whose objective the design lost keeps its tally and adds no IP', () => {
        const state = play(parts, [define('gone'), roll('success')]);
        expect(state.log.some(({ missing }) => missing)).toBe(false);
        expect(state.improvised[0].tally.success).toBe(1);
        expect(state.objectives.heist.offCard).toBe(0);
    });
});
