import { describe, expect, it } from 'vitest';
import { optionInput, twoOptions } from '../helpers';
import { adjustIp, markObstacleOvercome, partyOf, play, result } from './helpers';

const group = (id: string, ip: number | object = 3, extra: object = {}) => ({
    id,
    name: id,
    scope: 'group' as const,
    ip: ip as number,
    options: twoOptions(),
    ...extra,
});
const individual = (id: string, ip = 2) => ({ ...group(id, ip), scope: 'individual' as const });

describe('core results on a group obstacle', () => {
    // GM Core pg. 196 to 199 (https://2e.aonprd.com/Rules.aspx?ID=3059): critical success 2 IP, success 1 IP,
    // failure 1 AP, critical failure 2 AP.
    it.each([
        ['criticalSuccess', 2, 0],
        ['success', 1, 0],
        ['failure', 0, 1],
        ['criticalFailure', 0, 2],
    ] as const)('gives a %s %i IP and %i visible AP', (degree, ip, ap) => {
        const state = play({ obstacles: [group('gate')] }, [result('gate', degree)]);
        expect(state.obstacles.gate).toMatchObject({ ip, need: 3, status: 'open', pcs: {} });
        expect(state.ap).toMatchObject({ visible: ap, hidden: 0, total: ap });
    });

    it('records what each result changed', () => {
        const state = play({ obstacles: [group('gate')] }, [
            result('gate', 'criticalSuccess'),
            result('gate', 'failure'),
        ]);
        expect(state.log.map((entry) => entry.changes)).toEqual([
            [{ kind: 'ip', obstacle: 'gate', amount: 2 }],
            [{ kind: 'ap', pool: 'visible', amount: 1 }],
        ]);
    });

    it('never gives more IP than the obstacle needs, and says how much was really earned', () => {
        const state = play({ obstacles: [group('gate')] }, [
            result('gate', 'criticalSuccess'),
            result('gate', 'criticalSuccess'),
            result('gate', 'success'),
        ]);
        expect(state.obstacles.gate).toMatchObject({ ip: 3, status: 'overcome' });
        expect(state.log.map((entry) => entry.changes)).toEqual([
            [{ kind: 'ip', obstacle: 'gate', amount: 2 }],
            [
                { kind: 'ip', obstacle: 'gate', amount: 1 },
                { kind: 'obstacleOvercome', obstacle: 'gate' },
            ],
            [],
        ]);
    });

    it('pools the IP of a group obstacle whoever rolled', () => {
        const state = play({ obstacles: [group('gate')] }, [
            result('gate', 'success', { pc: 'pc1' }),
            result('gate', 'success', { pc: 'pc2' }),
        ]);
        expect(state.obstacles.gate).toMatchObject({ ip: 2, pcs: {} });
    });

    it('scales the IP an obstacle needs with the party', () => {
        const scaled = { obstacles: [group('gate', { base: 2, add: 1, beyond: 4 })] };
        expect(play(scaled, [], partyOf(4)).obstacles.gate.need).toBe(2);
        expect(play(scaled, [], partyOf(6)).obstacles.gate.need).toBe(4);
    });

    it('still applies a result to an obstacle that is already overcome', () => {
        const state = play({ obstacles: [group('gate', 1)] }, [
            result('gate', 'success'),
            result('gate', 'criticalFailure'),
        ]);
        expect(state.obstacles.gate.status).toBe('overcome');
        expect(state.ap.visible).toBe(2);
    });
});

describe('core results on an individual obstacle', () => {
    const design = { obstacles: [individual('wall')] };

    it('tracks each PC alone and caps each at what the obstacle needs', () => {
        const state = play(design, [
            result('wall', 'criticalSuccess', { pc: 'pc1' }),
            result('wall', 'criticalSuccess', { pc: 'pc1' }),
            result('wall', 'success', { pc: 'pc2' }),
        ]);
        expect(state.obstacles.wall).toMatchObject({
            need: 2,
            status: 'open',
            pcs: {
                pc1: { ip: 2, done: true },
                pc2: { ip: 1, done: false },
                pc3: { ip: 0, done: false },
                pc4: { ip: 0, done: false },
            },
        });
        expect(state.log[0].changes).toEqual([{ kind: 'ip', obstacle: 'wall', amount: 2, pc: 'pc1' }]);
        expect(state.log[1].changes).toEqual([]);
    });

    it('is overcome once every PC of the party has overcome it', () => {
        const everyone = ['pc1', 'pc2', 'pc3'].map((pc) => result('wall', 'criticalSuccess', { pc }));
        expect(play(design, everyone.slice(0, 2), partyOf(3)).obstacles.wall.status).toBe('open');
        const state = play(design, everyone, partyOf(3));
        expect(state.obstacles.wall.status).toBe('overcome');
        expect(state.log[2].changes).toContainEqual({ kind: 'obstacleOvercome', obstacle: 'wall' });
    });

    it('adds the Awareness Points of a failure to the party whoever failed', () => {
        expect(play(design, [result('wall', 'criticalFailure', { pc: 'pc3' })]).ap.visible).toBe(2);
    });

    it('gives no IP for a success with no PC named, since the IP would belong to nobody', () => {
        const state = play(design, [result('wall', 'criticalSuccess')]);
        expect(Object.values(state.obstacles.wall.pcs).map(({ ip }) => ip)).toEqual([0, 0, 0, 0]);
        expect(state.log[0].changes).toEqual([]);
    });

    it('keeps the IP of a PC who has left the party out of the count', () => {
        const state = play(design, [result('wall', 'criticalSuccess', { pc: 'pc9' })], partyOf(2));
        expect(state.obstacles.wall).toMatchObject({ pcs: { pc1: { ip: 0 }, pc2: { ip: 0 } } });
        expect(Object.keys(state.obstacles.wall.pcs)).toEqual(['pc1', 'pc2']);
    });

    it('cannot be tracked, and so is never overcome by IP, without a party', () => {
        const state = play(design, [result('wall', 'criticalSuccess', { pc: 'pc1' })], partyOf(0));
        expect(state.obstacles.wall).toMatchObject({ status: 'open', pcs: {} });
    });
});

describe('manual changes to obstacles', () => {
    it('adds and removes IP between 0 and what the obstacle needs', () => {
        const state = play({ obstacles: [group('gate')] }, [
            adjustIp({ obstacle: 'gate', amount: 5 }),
            adjustIp({ obstacle: 'gate', amount: -1 }),
            adjustIp({ obstacle: 'gate', amount: -9 }),
        ]);
        expect(state.obstacles.gate.ip).toBe(0);
        expect(state.log.map((entry) => entry.changes)).toEqual([
            [
                { kind: 'ip', obstacle: 'gate', amount: 3 },
                { kind: 'obstacleOvercome', obstacle: 'gate' },
            ],
            [{ kind: 'ip', obstacle: 'gate', amount: -1 }],
            [{ kind: 'ip', obstacle: 'gate', amount: -2 }],
        ]);
    });

    it('changes the IP of one PC on an individual obstacle', () => {
        const state = play({ obstacles: [individual('wall')] }, [adjustIp({ obstacle: 'wall', amount: 1, pc: 'pc2' })]);
        expect(state.obstacles.wall.pcs.pc2).toEqual({ ip: 1, done: false });
    });

    it('marks an obstacle overcome whatever its IP, and unmarks it', () => {
        const marked = play({ obstacles: [group('gate')] }, [markObstacleOvercome('gate')]);
        expect(marked.obstacles.gate).toMatchObject({ status: 'overcome', ip: 0 });
        expect(marked.log[0].changes).toEqual([
            { kind: 'obstacleMarked', obstacle: 'gate', marked: true },
            { kind: 'obstacleOvercome', obstacle: 'gate' },
        ]);
        const unmarked = play({ obstacles: [group('gate')] }, [
            markObstacleOvercome('gate'),
            markObstacleOvercome('gate', false),
        ]);
        expect(unmarked.obstacles.gate.status).toBe('open');
        expect(unmarked.log[1].changes).toEqual([{ kind: 'obstacleMarked', obstacle: 'gate', marked: false }]);
    });

    it('marks an individual obstacle overcome for the whole party', () => {
        expect(play({ obstacles: [individual('wall')] }, [markObstacleOvercome('wall')]).obstacles.wall.status).toBe(
            'overcome',
        );
    });
});

describe('what a result remembers', () => {
    const lock = group('lock', 3, {
        options: [
            optionInput('pick', {
                dc: { kind: 'level', adjustment: 'hard' },
                dcOverrides: [{ when: { kind: 'successOnObstacle', obstacle: 'lock' }, dc: { kind: 'level' } }],
            }),
            optionInput('force', { closedWhen: { kind: 'successOnOption', element: 'lock', option: 'pick' } }),
        ],
    });

    // A level 5 party has a level-based DC of 20 (GM Core pg. 53, https://2e.aonprd.com/Rules.aspx?ID=2627).
    it('resolves every option: DC, difficulty and whether it is closed', () => {
        expect(play({ obstacles: [lock] }, []).obstacles.lock.options).toEqual({
            pick: { dc: { beforeIncrease: 22, value: 22 }, difficulty: 'harder', closed: false },
            force: { dc: { beforeIncrease: 20, value: 20 }, difficulty: 'none', closed: false },
        });
    });

    it('lowers a DC that drops after the first success on the obstacle, whichever button recorded it', () => {
        const state = play({ obstacles: [lock] }, [result('lock', 'success')]);
        expect(state.obstacles.lock.options.pick).toEqual({
            dc: { beforeIncrease: 20, value: 20 },
            difficulty: 'none',
            closed: false,
        });
    });

    it('does not count a failure as a success on the obstacle', () => {
        expect(play({ obstacles: [lock] }, [result('lock', 'failure')]).obstacles.lock.options.pick.dc.value).toBe(22);
    });

    it('knows a success on a named option only when the result named it', () => {
        expect(play({ obstacles: [lock] }, [result('lock', 'success')]).obstacles.lock.options.force.closed).toBe(
            false,
        );
        const named = play({ obstacles: [lock] }, [result('lock', 'success', { option: 'pick' })]);
        expect(named.obstacles.lock.options.force.closed).toBe(true);
    });

    it('treats a result that names an option the obstacle lacks as a result on the obstacle', () => {
        const state = play({ obstacles: [lock] }, [result('lock', 'success', { option: 'gone' })]);
        expect(state.obstacles.lock.ip).toBe(1);
        expect(state.orphans).toEqual([]);
    });
});
