import { describe, expect, it } from 'vitest';
import { twoOptions } from '../helpers';
import { markObjectiveComplete, markObstacleOvercome, play, result } from './helpers';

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
});
