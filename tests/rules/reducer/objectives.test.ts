import { describe, expect, it } from 'vitest';
import { reduce } from '../../../src/rules/reducer';
import { design as designOf, twoOptions } from '../helpers';
import {
    adjustAp,
    adjustProgress,
    flagChange,
    logOf,
    markObjectiveComplete,
    markObstacleOvercome,
    markPcDone,
    partyOf,
    play,
    result,
    start,
    undo,
} from './helpers';

const obstacle = (id: string, extra: object = {}) => ({
    id,
    name: id,
    scope: 'group' as const,
    ip: 1,
    options: twoOptions(),
    ...extra,
});
const individual = (id: string) => obstacle(id, { scope: 'individual' });
const objective = (id: string, obstacles: string[], extra: object = {}) => ({ id, name: id, obstacles, ...extra });
const win = (id: string) => result(id, 'success');

describe('an objective complete when all its obstacles are overcome', () => {
    const design = { obstacles: [obstacle('gate'), obstacle('hall')], objectives: [objective('in', ['gate', 'hall'])] };

    it('counts the obstacles overcome', () => {
        expect(play(design, []).objectives.in).toEqual({
            complete: false,
            hidden: false,
            marked: false,
            skipped: false,
            progress: 0,
            target: 2,
            offCard: 0,
            missingRequired: [],
            pcs: {},
            markedPcs: [],
        });
        expect(play(design, [win('gate')]).objectives.in).toMatchObject({ complete: false, progress: 1, target: 2 });
    });

    it('is complete with the last obstacle, and says so in the log', () => {
        const state = play(design, [win('gate'), win('hall')]);
        expect(state.objectives.in).toMatchObject({ complete: true, progress: 2 });
        expect(state.log[1].changes).toEqual([
            { kind: 'ip', obstacle: 'hall', amount: 1 },
            { kind: 'obstacleOvercome', obstacle: 'hall' },
            { kind: 'objectiveComplete', objective: 'in' },
        ]);
    });

    it('is not complete merely because it has no obstacles', () => {
        expect(play({ objectives: [objective('in', [])] }, []).objectives.in.complete).toBe(false);
    });
});

describe('an objective with an IP target', () => {
    const pooled = (required: string[] = []) => ({
        obstacles: [obstacle('gate', { ip: 2 }), obstacle('hall', { ip: 2 }), obstacle('vault', { ip: 3 })],
        objectives: [
            objective('heist', ['gate', 'hall', 'vault'], {
                completion: { kind: 'ipTarget', target: { base: 4, add: 1, beyond: 4 }, required },
            }),
        ],
    });
    const twoEach = [result('gate', 'criticalSuccess'), result('hall', 'criticalSuccess')];

    it('adds up the IP earned across its obstacles against the target for the party', () => {
        expect(play(pooled(), [result('gate', 'criticalSuccess'), win('vault')]).objectives.heist).toMatchObject({
            complete: false,
            progress: 3,
            target: 4,
        });
        expect(play(pooled(), twoEach).objectives.heist.complete).toBe(true);
        expect(play(pooled(), twoEach, partyOf(6)).objectives.heist).toMatchObject({ complete: false, target: 6 });
    });

    it('waits for every required obstacle even with the target met', () => {
        const waiting = play(pooled(['vault']), twoEach).objectives.heist;
        expect(waiting).toMatchObject({ complete: false, progress: 4, missingRequired: ['vault'] });
        const done = play(pooled(['vault']), [...twoEach, markObstacleOvercome('vault')]).objectives.heist;
        expect(done).toMatchObject({ complete: true, missingRequired: [] });
    });

    it('counts off-card progress toward the target, and never lets the counter go below 0', () => {
        const state = play(pooled(), [win('gate'), adjustProgress('heist', 2), adjustProgress('heist', 1)]);
        expect(state.objectives.heist).toMatchObject({ complete: true, progress: 4, offCard: 3 });
        expect(state.log.slice(1).map((entry) => entry.changes)).toEqual([
            [{ kind: 'offCard', objective: 'heist', amount: 2 }],
            [
                { kind: 'offCard', objective: 'heist', amount: 1 },
                { kind: 'objectiveComplete', objective: 'heist' },
            ],
        ]);
        const floored = play(pooled(), [adjustProgress('heist', 1), adjustProgress('heist', -5)]);
        expect(floored.objectives.heist.offCard).toBe(0);
        expect(floored.log[1].changes).toEqual([{ kind: 'offCard', objective: 'heist', amount: -1 }]);
    });

    it('counts what every PC has earned on an individual obstacle', () => {
        const design = {
            obstacles: [individual('wall')],
            objectives: [objective('heist', ['wall'], { completion: { kind: 'ipTarget', target: 3 } })],
        };
        const climbs = ['pc1', 'pc2', 'pc3'].map((pc) => result('wall', 'success', { pc }));
        expect(play(design, climbs.slice(0, 2)).objectives.heist).toMatchObject({ complete: false, progress: 2 });
        expect(play(design, climbs).objectives.heist.complete).toBe(true);
    });
});

describe('an objective that needs any N of its obstacles', () => {
    const design = {
        obstacles: [obstacle('gate'), obstacle('hall'), obstacle('roof')],
        objectives: [objective('in', ['gate', 'hall', 'roof'], { completion: { kind: 'pickN', count: 2 } })],
    };

    it('is complete once N are overcome, whichever they are', () => {
        expect(play(design, [win('roof')]).objectives.in).toMatchObject({ complete: false, progress: 1, target: 2 });
        expect(play(design, [win('roof'), win('gate')]).objectives.in.complete).toBe(true);
    });
});

describe('an objective each PC completes by any one obstacle', () => {
    const design = {
        obstacles: [individual('door'), individual('roof'), obstacle('gate')],
        objectives: [objective('in', ['door', 'roof', 'gate'], { completion: { kind: 'eachPcAnyOne' } })],
    };
    const by = (id: string, pc: string) => result(id, 'success', { pc });

    it('follows each PC, who may each take a different way', () => {
        const state = play(design, [by('door', 'pc1'), by('roof', 'pc2')], partyOf(3));
        expect(state.objectives.in).toMatchObject({
            complete: false,
            progress: 2,
            target: 3,
            pcs: { pc1: true, pc2: true, pc3: false },
        });
        expect(
            play(design, [by('door', 'pc1'), by('roof', 'pc2'), by('roof', 'pc3')], partyOf(3)).objectives.in.complete,
        ).toBe(true);
    });

    it('does not count a group obstacle as any PC having found a way', () => {
        expect(play(design, [result('gate', 'success')], partyOf(2)).objectives.in.progress).toBe(0);
    });

    it('lets the GM mark a PC done, and take the mark back', () => {
        const marked = play(design, [markPcDone({ objective: 'in', pc: 'pc2' })], partyOf(2));
        expect(marked.objectives.in.pcs).toEqual({ pc1: false, pc2: true });
        expect(marked.log[0].changes).toEqual([{ kind: 'pcMarked', objective: 'in', pc: 'pc2', marked: true }]);
        const unmarked = play(
            design,
            [markPcDone({ objective: 'in', pc: 'pc2' }), markPcDone({ objective: 'in', pc: 'pc2', marked: false })],
            partyOf(2),
        );
        expect(unmarked.objectives.in.pcs.pc2).toBe(false);
    });

    it('is never complete without a party to follow', () => {
        expect(play(design, [], partyOf(0)).objectives.in).toMatchObject({ complete: false, target: 0, pcs: {} });
    });
});

describe('completing an objective another way', () => {
    const design = {
        flags: [{ id: 'alarm', label: 'Alarm' }],
        obstacles: [obstacle('gate')],
        objectives: [
            objective('in', ['gate']),
            objective('out', [], { autoComplete: { kind: 'flag', flag: 'alarm' } }),
        ],
    };

    it('lets the GM mark it complete, and take the mark back', () => {
        const marked = play(design, [markObjectiveComplete('in')]);
        expect(marked.objectives.in).toMatchObject({ complete: true, progress: 0 });
        expect(marked.log[0].changes).toEqual([
            { kind: 'objectiveMarked', objective: 'in', marked: true },
            { kind: 'objectiveComplete', objective: 'in' },
        ]);
        expect(
            play(design, [markObjectiveComplete('in'), markObjectiveComplete('in', false)]).objectives.in.complete,
        ).toBe(false);
    });

    it('completes it for good once its own condition has held', () => {
        expect(play(design, []).objectives.out.complete).toBe(false);
        const state = play(design, [flagChange('alarm', true), flagChange('alarm', false)]);
        expect(state.objectives.out.complete).toBe(true);
        expect(state.log[0].changes).toContainEqual({ kind: 'objectiveComplete', objective: 'out' });
    });
});

describe('an obstacle and an objective that share an id', () => {
    // The checker warns about a shared id, but the design still parses, so the replay must keep the two apart.
    const design = {
        flags: [{ id: 'alarm', label: 'Alarm' }],
        obstacles: [obstacle('same')],
        objectives: [
            objective('same', [], { autoComplete: { kind: 'flag', flag: 'alarm' } }),
            objective('in', ['same']),
        ],
    };

    it('does not overcome the obstacle because the objective completed itself', () => {
        const state = play(design, [flagChange('alarm', true)]);
        expect(state.objectives.same.complete).toBe(true);
        expect(state.obstacles.same.status).toBe('open');
        expect(state.objectives.in.complete).toBe(false);
    });
});

describe('the outcome of the run', () => {
    const design = {
        awareness: { failAt: 4 },
        startOptions: [{ id: 'short', label: 'Short', skipObjectives: ['out'] }],
        obstacles: [obstacle('gate'), obstacle('door')],
        objectives: [objective('in', ['gate']), objective('out', ['door'])],
    };
    const outcome = (steps: Parameters<typeof play>[1], parts: Parameters<typeof play>[0] = design) => {
        const { succeeded, failed } = play(parts, steps);
        return { succeeded, failed };
    };

    it('has not succeeded until every objective is complete', () => {
        expect(outcome([])).toEqual({ succeeded: false, failed: false });
        expect(outcome([win('gate')]).succeeded).toBe(false);
        expect(outcome([win('gate'), win('door')])).toEqual({ succeeded: true, failed: false });
    });

    it('does not wait for an objective the start option skipped', () => {
        expect(outcome([start('short'), win('gate')]).succeeded).toBe(true);
    });

    it('has never succeeded for a design with no objectives', () => {
        expect(outcome([], {}).succeeded).toBe(false);
    });

    it('has failed when the total reaches the failure threshold, hidden points included', () => {
        expect(outcome([adjustAp('visible', 3)]).failed).toBe(false);
        expect(outcome([adjustAp('visible', 3), adjustAp('hidden', 1)])).toEqual({ succeeded: false, failed: true });
    });

    it('says both when the party completes everything after the house has caught on', () => {
        expect(outcome([adjustAp('visible', 9), win('gate'), win('door')])).toEqual({ succeeded: true, failed: true });
    });

    it('has failed once the failure threshold was reached, even after the total drops below it again', () => {
        expect(outcome([adjustAp('visible', 4), adjustAp('visible', -1)]).failed).toBe(true);
    });

    it('has not failed any more once the event that reached the threshold is undone', () => {
        const log = undo(logOf(adjustAp('visible', 4), adjustAp('visible', -1)), 'e1');
        expect(reduce(designOf(design), partyOf(), log).failed).toBe(false);
    });

    it('locks nothing: events keep applying after failure and after success', () => {
        const state = play(design, [adjustAp('visible', 9), win('gate'), win('door'), result('gate', 'failure')]);
        expect(state.ap.visible).toBe(10);
        expect(state.log[3].changes).toEqual([{ kind: 'ap', pool: 'visible', amount: 1 }]);
    });
});

describe('obstacles the party cannot attempt yet, or any more', () => {
    const design = {
        flags: [{ id: 'password', label: 'Password' }],
        awareness: {
            failAt: 20,
            bands: [
                { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
                { id: 'roused', name: 'Roused', thresholds: [{ id: 'roused-1', from: 5 }] },
            ],
        },
        obstacles: [
            obstacle('floor', {
                requirements: { text: 'Knows the password', condition: { kind: 'flag', flag: 'password' } },
            }),
            obstacle('clerks', { closedWhen: { kind: 'bandReached', band: 'roused' } }),
            obstacle('first'),
            obstacle('second'),
            obstacle('third'),
        ],
        objectives: [objective('route', ['first', 'second', 'third'], { order: 'strict' })],
    };

    it('locks an obstacle while its requirement does not hold', () => {
        expect(play(design, []).obstacles.floor).toMatchObject({ status: 'locked', lock: { by: 'requirements' } });
        const open = play(design, [flagChange('password', true)]).obstacles.floor;
        expect(open.status).toBe('open');
        expect('lock' in open).toBe(false);
    });

    it('closes an obstacle once its condition holds, and keeps it closed when the total drops again', () => {
        expect(play(design, []).obstacles.clerks.status).toBe('open');
        expect(play(design, [adjustAp('visible', 5)]).obstacles.clerks.status).toBe('closed');
        expect(play(design, [adjustAp('visible', 5), adjustAp('visible', -5)]).obstacles.clerks.status).toBe('closed');
    });

    it('keeps an obstacle overcome even when it would now be closed or locked', () => {
        const state = play(design, [win('clerks'), win('floor'), adjustAp('visible', 5)]);
        expect(state.obstacles.clerks.status).toBe('overcome');
        expect(state.obstacles.floor.status).toBe('overcome');
    });

    it('locks each obstacle of a strictly ordered objective behind the first one still to overcome', () => {
        const fresh = play(design, []).obstacles;
        expect(fresh.first.status).toBe('open');
        expect(fresh.second).toMatchObject({ status: 'locked', lock: { by: 'order', after: 'first' } });
        expect(fresh.third).toMatchObject({ status: 'locked', lock: { by: 'order', after: 'first' } });
        const later = play(design, [win('first')]).obstacles;
        expect(later.second.status).toBe('open');
        expect(later.third).toMatchObject({ status: 'locked', lock: { by: 'order', after: 'second' } });
    });

    it('treats the status as a hint: a result on a locked or closed obstacle still applies', () => {
        const state = play(design, [win('floor'), win('third'), adjustAp('visible', 5), result('clerks', 'failure')]);
        expect(state.obstacles.floor.status).toBe('overcome');
        expect(state.obstacles.third.status).toBe('overcome');
        expect(state.ap.visible).toBe(6);
    });
});
