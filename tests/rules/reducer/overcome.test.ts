import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { migrateDesign } from '../../../src/rules/migrations';
import { reduce } from '../../../src/rules/reducer';
import { parseDesign } from '../../../src/rules/schema/design';
import { twoOptions } from '../helpers';
import { flagChange, logOf, markObstacleOvercome, partyOf, play, result, start } from './helpers';

// An obstacle overcome by the GM's mark or by its own condition is overcome everywhere it is counted, whatever IP
// was earned on it.
const group = (id: string, ip: number, extra: object = {}) => ({
    id,
    name: id,
    scope: 'group' as const,
    ip,
    options: twoOptions(),
    ...extra,
});
const individual = (id: string, ip: number, extra: object = {}) => ({
    ...group(id, ip, extra),
    scope: 'individual' as const,
});
const pooled = (obstacles: string[], target: number) => ({
    id: 'heist',
    name: 'Heist',
    obstacles,
    completion: { kind: 'ipTarget' as const, target },
});

describe('the shape of an obstacle in state', () => {
    const design = { obstacles: [group('gate', 3), individual('wall', 2)] };

    it('gives a group obstacle its pool and no PCs', () => {
        const { gate } = play(design, [result('gate', 'success')]).obstacles;
        expect(gate).toMatchObject({ scope: 'group', need: 3, ip: 1, pcs: {} });
    });

    it('gives an individual obstacle each PC and no pool, so that no sum is shown against the need of one PC', () => {
        const { wall } = play(design, [result('wall', 'success', { pc: 'pc1' })], partyOf(2)).obstacles;
        expect(wall).toMatchObject({
            scope: 'individual',
            need: 2,
            pcs: { pc1: { ip: 1, done: false }, pc2: { ip: 0, done: false } },
        });
        expect('ip' in wall).toBe(false);
    });
});

describe('an obstacle overcome by a mark or by its own condition', () => {
    it('counts for its full need toward an IP target when it is a group obstacle', () => {
        const design = { obstacles: [group('gate', 2), group('vault', 3)], objectives: [pooled(['gate', 'vault'], 5)] };
        const worked = [result('vault', 'criticalSuccess'), result('vault', 'success')];
        expect(play(design, worked).objectives.heist).toMatchObject({ complete: false, progress: 3 });
        const marked = play(design, [...worked, markObstacleOvercome('gate')]);
        expect(marked.objectives.heist).toMatchObject({ complete: true, progress: 5, target: 5 });
        expect(marked.obstacles.gate).toMatchObject({ status: 'overcome', ip: 0 });
    });

    it('counts no more than its need when IP was also earned on it', () => {
        const design = { obstacles: [group('gate', 2), group('vault', 3)], objectives: [pooled(['gate', 'vault'], 5)] };
        const state = play(design, [result('gate', 'success'), markObstacleOvercome('gate')]);
        expect(state.objectives.heist.progress).toBe(2);
    });

    it('counts for every party member toward an IP target when it is an individual obstacle', () => {
        const design = { obstacles: [individual('wall', 2)], objectives: [pooled(['wall'], 6)] };
        const state = play(
            design,
            [result('wall', 'success', { pc: 'pc1' }), markObstacleOvercome('wall')],
            partyOf(3),
        );
        expect(state.objectives.heist).toMatchObject({ complete: true, progress: 6 });
    });

    it('makes every party member done on an individual obstacle, and so done with a pick-one objective', () => {
        const design = {
            obstacles: [individual('door', 1), individual('roof', 1)],
            objectives: [
                { id: 'in', name: 'In', obstacles: ['door', 'roof'], completion: { kind: 'eachPcAnyOne' as const } },
            ],
        };
        const state = play(design, [markObstacleOvercome('roof')], partyOf(3));
        expect(state.obstacles.roof.pcs).toEqual({
            pc1: { ip: 0, done: true },
            pc2: { ip: 0, done: true },
            pc3: { ip: 0, done: true },
        });
        expect(state.objectives.in).toMatchObject({
            complete: true,
            progress: 3,
            pcs: { pc1: true, pc2: true, pc3: true },
        });
        expect(state.obstacles.door.pcs.pc1).toEqual({ ip: 0, done: false });
    });

    it('counts the same when the obstacle completed itself', () => {
        const design = {
            flags: [{ id: 'blown', label: 'Blown' }],
            obstacles: [
                group('grate', 2, { autoComplete: { when: { kind: 'flag', flag: 'blown' } } }),
                group('vault', 3),
            ],
            objectives: [pooled(['grate', 'vault'], 5)],
        };
        const state = play(design, [
            flagChange('blown', true),
            result('vault', 'criticalSuccess'),
            result('vault', 'success'),
        ]);
        expect(state.objectives.heist).toMatchObject({ complete: true, progress: 5 });
    });
});

describe('the loud route through the example design', () => {
    const journal = JSON.parse(
        readFileSync(new URL('../../../examples/example-infiltration.json', import.meta.url), 'utf8'),
    );
    const parsed = parseDesign(migrateDesign(journal.pages[0].system));
    if (!parsed.ok) throw new Error('the example design does not parse');

    it('reaches success: the blown grate counts for its IP toward the ledger', () => {
        const inside = ['pc1', 'pc2', 'pc3', 'pc4'].map((pc) => result('roof-skylight', 'success', { pc }));
        const log = logOf(
            start('quiet-night'),
            ...inside,
            flagChange('grate-blown', true),
            result('strongroom-door', 'criticalSuccess'),
            result('strongroom-door', 'success'),
        );
        const state = reduce(parsed.design, partyOf(4), log);
        expect(state.obstacles['cellar-grate']).toMatchObject({ status: 'overcome', ip: 0, need: 2 });
        expect(state.objectives['reach-the-ledger']).toMatchObject({ complete: true, progress: 5, target: 5 });
        expect(state.succeeded).toBe(true);
    });
});
