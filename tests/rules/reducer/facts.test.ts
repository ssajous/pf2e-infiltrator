import { describe, expect, it } from 'vitest';
import { twoOptions } from '../helpers';
import {
    type Step,
    adjustAp,
    edgePointGrant,
    endRound,
    flagChange,
    markObjectiveComplete,
    play,
    preparationResult,
    result,
} from './helpers';

// Each fact is asked through an obstacle that is locked until a condition on it holds.
const bands = [
    { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
    {
        id: 'uneasy',
        name: 'Uneasy',
        thresholds: [
            { id: 'uneasy-1', from: 3 },
            { id: 'uneasy-2', from: 5 },
        ],
    },
];
const gate = { id: 'gate', name: 'Gate', scope: 'group' as const, ip: 2, options: twoOptions() };

function lockedUntil(condition: Record<string, unknown>, steps: Step[]): boolean {
    const state = play(
        {
            flags: [{ id: 'warned', label: 'Warned' }],
            awareness: { failAt: 20, bands },
            objectives: [{ id: 'in', name: 'In', obstacles: ['gate'] }],
            obstacles: [gate, { ...gate, id: 'door', requirements: { condition: condition as never } }],
            preparation: { activities: [{ id: 'scout', name: 'Scout' }] },
        },
        steps,
    );
    return state.obstacles.door.status === 'locked';
}

describe('the facts conditions ask of a replay', () => {
    it.each<[string, Record<string, unknown>, Step[]]>([
        ['a flag', { kind: 'flag', flag: 'warned' }, [flagChange('warned', true)]],
        ['an obstacle overcome', { kind: 'obstacleOvercome', obstacle: 'gate' }, [result('gate', 'criticalSuccess')]],
        ['an objective complete', { kind: 'objectiveComplete', objective: 'in' }, [markObjectiveComplete('in')]],
        ['a success on an obstacle', { kind: 'successOnObstacle', obstacle: 'gate' }, [result('gate', 'success')]],
        [
            'a success on a named option',
            { kind: 'successOnOption', element: 'gate', option: 'second' },
            [result('gate', 'success', { option: 'second' })],
        ],
        ['total AP at a number', { kind: 'apAtLeast', ap: 2 }, [adjustAp('visible', 1), adjustAp('hidden', 1)]],
        ['a band reached', { kind: 'bandReached', band: 'uneasy' }, [adjustAp('hidden', 3)]],
        ['a threshold reached', { kind: 'thresholdReached', threshold: 'uneasy-2' }, [adjustAp('visible', 5)]],
        ['the round', { kind: 'roundAtLeast', round: 3 }, [endRound(), endRound()]],
    ])('answers %s from what has happened', (_label, condition, steps) => {
        expect(lockedUntil(condition, steps.slice(0, -1))).toBe(true);
        expect(lockedUntil(condition, steps)).toBe(false);
    });

    it('answers total AP below a number from the total now, not from the highest it has been', () => {
        const below = { kind: 'apBelow', ap: 2 };
        expect(lockedUntil(below, [])).toBe(false);
        expect(lockedUntil(below, [adjustAp('visible', 2)])).toBe(true);
        expect(lockedUntil(below, [adjustAp('visible', 2), adjustAp('visible', -1)])).toBe(false);
    });

    it('keeps a band and a threshold reached after the total drops below them', () => {
        const dropped = [adjustAp('visible', 5), adjustAp('visible', -5)];
        expect(lockedUntil({ kind: 'bandReached', band: 'uneasy' }, dropped)).toBe(false);
        expect(lockedUntil({ kind: 'thresholdReached', threshold: 'uneasy-2' }, dropped)).toBe(false);
    });

    it('does not know a band or a threshold the design lacks as reached', () => {
        expect(lockedUntil({ kind: 'bandReached', band: 'nowhere' }, [adjustAp('visible', 9)])).toBe(true);
        expect(lockedUntil({ kind: 'thresholdReached', threshold: 'nowhere' }, [adjustAp('visible', 9)])).toBe(true);
    });

    it('answers whether an activity has succeeded from its preparation results', () => {
        const succeeded = { kind: 'activitySucceeded', activity: 'scout' };
        const scouted = (degree: 'success' | 'failure') => preparationResult({ activity: 'scout', degree });
        expect(lockedUntil(succeeded, [])).toBe(true);
        expect(lockedUntil(succeeded, [scouted('failure')])).toBe(true);
        expect(lockedUntil(succeeded, [scouted('failure'), scouted('success')])).toBe(false);
    });

    it('answers the number of Edge Points held and not spent', () => {
        const none = { kind: 'unspentEdgePoints', equals: 0 };
        const pass = { name: 'Pass', playerText: '', gmTruth: '', kind: 'good' as const };
        expect(lockedUntil(none, [])).toBe(false);
        expect(lockedUntil(none, [edgePointGrant(pass)])).toBe(true);
        expect(lockedUntil({ kind: 'unspentEdgePoints', equals: 1 }, [edgePointGrant(pass)])).toBe(false);
    });
});
