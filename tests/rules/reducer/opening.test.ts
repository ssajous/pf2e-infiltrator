import { describe, expect, it } from 'vitest';
import { twoOptions } from '../helpers';
import { adjustAp, play } from './helpers';

// What already holds when a run opens has no event to belong to. The state says what it brought about.
const design = {
    flags: [
        { id: 'open-house', label: 'Open house', initial: true },
        { id: 'noticed', label: 'Noticed' },
    ],
    awareness: {
        failAt: 20,
        bands: [
            { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
            { id: 'roused', name: 'Roused', thresholds: [{ id: 'roused-1', from: 5 }] },
        ],
    },
    obstacles: [
        {
            id: 'gate',
            name: 'Gate',
            scope: 'group' as const,
            ip: 2,
            options: twoOptions(),
            autoComplete: {
                when: { kind: 'flag' as const, flag: 'open-house' },
                effects: [
                    { kind: 'ap' as const, amount: 1 },
                    { kind: 'setFlag' as const, flag: 'noticed' },
                ],
            },
        },
    ],
    timers: [{ id: 'dawn', name: 'Dawn', rounds: 6, startsWhen: { threshold: 'calm-0' } }],
};

describe('what holds when a run opens', () => {
    it('is noted in the state, since no log entry can note it', () => {
        const state = play(design, []);
        expect(state.opening).toEqual([
            { kind: 'ap', pool: 'visible', amount: 1 },
            { kind: 'flag', flag: 'noticed', value: true },
            { kind: 'obstacleOvercome', obstacle: 'gate' },
            { kind: 'thresholdReached', threshold: 'calm-0' },
            { kind: 'timerStarted', timer: 'dawn' },
        ]);
        expect(state.obstacles.gate.status).toBe('overcome');
        expect(state.timers.dawn).toMatchObject({ status: 'running', roundsLeft: 6 });
        expect(state.log).toEqual([]);
    });

    it('is not repeated in the entry of the first event', () => {
        const state = play(design, [adjustAp('visible', 1)]);
        expect(state.log[0].changes).toEqual([{ kind: 'ap', pool: 'visible', amount: 1 }]);
        expect(state.opening).toHaveLength(5);
    });

    it('gives an Edge Point granted at the opening an id with no event in front, and no granting event', () => {
        const gift = { kind: 'grantEdgePoint' as const, edgePoint: { name: 'Rope' } };
        const gate = { ...design.obstacles[0], autoComplete: { ...design.obstacles[0].autoComplete, effects: [gift] } };
        const state = play({ ...design, obstacles: [gate] }, []);
        expect(state.edgePoints).toEqual([
            {
                id: '-1',
                edgePoint: { name: 'Rope', playerText: '', gmTruth: '', kind: 'good' },
                origin: { element: 'gate', list: 'autoComplete', grant: 0 },
                spent: false,
                poisoned: false,
                suggests: 'success',
            },
        ]);
        expect(state.opening).toContainEqual({ kind: 'edgePointGranted', edgePoint: '-1' });
    });

    it('notes only the first threshold for a design that asks nothing more of its opening', () => {
        expect(play({ awareness: design.awareness }, []).opening).toEqual([
            { kind: 'thresholdReached', threshold: 'calm-0' },
        ]);
        expect(play({}, []).opening).toEqual([]);
    });
});
