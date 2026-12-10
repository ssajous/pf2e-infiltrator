import { describe, expect, it } from 'vitest';
import { twoOptions } from '../helpers';
import { markObjectiveComplete, markObstacleOvercome, markPcDone, play, result } from './helpers';

const parts = {
    obstacles: [{ id: 'gate', name: 'Gate', scope: 'group' as const, ip: 1, options: twoOptions() }],
    objectives: [{ id: 'in', name: 'In', obstacles: ['gate'] }],
};

describe('manual marks in the state', () => {
    it('tells a mark from completion through play', () => {
        const played = play(parts, [result('gate', 'success')]);
        expect([played.obstacles.gate.status, played.obstacles.gate.marked]).toEqual(['overcome', false]);
        expect([played.objectives.in.complete, played.objectives.in.marked]).toEqual([true, false]);
        const marked = play(parts, [markObstacleOvercome('gate'), markObjectiveComplete('in')]);
        expect([marked.obstacles.gate.marked, marked.objectives.in.marked]).toEqual([true, true]);
        const cleared = play(parts, [markObstacleOvercome('gate'), markObstacleOvercome('gate', false)]);
        expect(cleared.obstacles.gate.marked).toBe(false);
    });

    it('lists the PCs the GM marked done on a pick-one objective, apart from those done through play', () => {
        const pickOne = {
            obstacles: [{ id: 'door', name: 'Door', scope: 'individual' as const, ip: 1, options: twoOptions() }],
            objectives: [{ id: 'in', name: 'In', obstacles: ['door'], completion: { kind: 'eachPcAnyOne' as const } }],
        };
        const state = play(pickOne, [
            result('door', 'success', { pc: 'pc1' }),
            markPcDone({ objective: 'in', pc: 'pc2' }),
            markPcDone({ objective: 'in', pc: 'pc3' }),
            markPcDone({ objective: 'in', pc: 'pc3', marked: false }),
        ]);
        expect(state.objectives.in.markedPcs).toEqual(['pc2']);
        expect(state.objectives.in.pcs).toMatchObject({ pc1: true, pc2: true, pc3: false });
    });
});
