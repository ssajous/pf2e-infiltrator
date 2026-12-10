import { describe, expect, it } from 'vitest';
import { twoOptions } from '../helpers';
import { flagChange, markObstacleOvercome, play, result } from './helpers';

// An obstacle whose `closedWhen` holds is removed from what the party still has to do, unless it was overcome.
const obstacle = (id: string, extra: object = {}) => ({
    id,
    name: id,
    scope: 'group' as const,
    ip: 1,
    options: twoOptions(),
    ...extra,
});
const shut = { closedWhen: { kind: 'flag', flag: 'shut' } };
const win = (id: string) => result(id, 'success');
const close = flagChange('shut', true);
const design = (objective: object) => ({
    flags: [{ id: 'shut', label: 'Shut' }],
    obstacles: [obstacle('first'), obstacle('second', shut), obstacle('third')],
    objectives: [{ id: 'route', name: 'Route', obstacles: ['first', 'second', 'third'], ...objective }],
});

describe('a closed obstacle in a strictly ordered objective', () => {
    const strict = design({ order: 'strict' });

    it('is stepped over: the obstacle after it waits for the one before it', () => {
        const before = play(strict, [close]).obstacles;
        expect(before.second.status).toBe('closed');
        expect(before.third).toMatchObject({ status: 'locked', lock: { by: 'order', after: 'first' } });
        expect(play(strict, [close, win('first')]).obstacles.third.status).toBe('open');
    });

    it('holds the next obstacle back again when it reopens', () => {
        const state = play(strict, [close, win('first'), flagChange('shut', false)]);
        expect(state.obstacles.third).toMatchObject({ status: 'locked', lock: { by: 'order', after: 'second' } });
    });
});

describe('a closed obstacle in an objective that needs all its obstacles', () => {
    const all = design({});

    it('is left out of what the objective needs', () => {
        expect(play(all, [win('first'), win('third')]).objectives.route).toMatchObject({
            complete: false,
            progress: 2,
            target: 3,
        });
        const state = play(all, [win('first'), win('third'), close]);
        expect(state.objectives.route).toMatchObject({ complete: true, progress: 2, target: 2 });
        expect(state.log[2].changes).toContainEqual({ kind: 'objectiveComplete', objective: 'route' });
    });

    it('still counts when it was overcome, which closing does not take back', () => {
        const state = play(all, [win('second'), close, win('first'), win('third')]);
        expect(state.obstacles.second.status).toBe('overcome');
        expect(state.objectives.route).toMatchObject({ complete: true, progress: 3, target: 3 });
    });

    it('does not complete an objective whose obstacles have all closed', () => {
        const everything = {
            flags: [{ id: 'shut', label: 'Shut' }],
            obstacles: [obstacle('first', shut), obstacle('second', shut)],
            objectives: [{ id: 'route', name: 'Route', obstacles: ['first', 'second'] }],
        };
        expect(play(everything, [close]).objectives.route).toMatchObject({ complete: false, progress: 0, target: 0 });
    });
});

describe('a closed obstacle in other kinds of objective', () => {
    it('does not count toward any N', () => {
        const pick = design({ completion: { kind: 'pickN', count: 2 } });
        expect(play(pick, [close, win('first')]).objectives.route).toMatchObject({ complete: false, progress: 1 });
        expect(play(pick, [win('second'), close, win('first')]).objectives.route.complete).toBe(true);
    });

    it('keeps an IP target waiting when it is required and closed before it was overcome', () => {
        const pooled = design({ completion: { kind: 'ipTarget', target: 2, required: ['second'] } });
        const state = play(pooled, [close, win('first'), win('third')]);
        expect(state.objectives.route).toMatchObject({ complete: false, progress: 2, missingRequired: ['second'] });
        expect(
            play(pooled, [close, win('first'), win('third'), markObstacleOvercome('second')]).objectives.route.complete,
        ).toBe(true);
    });
});

describe('an obstacle that closes when its own objective is complete', () => {
    const circular = {
        obstacles: [obstacle('gate', { closedWhen: { kind: 'objectiveComplete', objective: 'in' } }), obstacle('hall')],
        objectives: [{ id: 'in', name: 'In', obstacles: ['gate', 'hall'] }],
    };

    it('does not send the replay in circles: the objective is not complete while that is being worked out', () => {
        const state = play(circular, [win('hall')]);
        expect(state.objectives.in).toMatchObject({ complete: false, progress: 1, target: 2 });
        expect(state.obstacles.gate.status).toBe('open');
        expect(play(circular, [win('hall'), win('gate')]).objectives.in.complete).toBe(true);
    });
});
