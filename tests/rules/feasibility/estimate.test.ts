import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type FeasibilityEstimate, estimateFeasibility } from '../../../src/rules/feasibility';
import { migrateDesign } from '../../../src/rules/migrations';
import type { Party } from '../../../src/rules/party';
import { type Design, type DesignInput, parseDesign } from '../../../src/rules/schema/design';
import { design, optionInput } from '../helpers';

type Parts = NonNullable<Parameters<typeof design>[0]>;
type CompletionInput = NonNullable<NonNullable<DesignInput['objectives']>[number]['completion']>;
type Adjustment = 'easy' | 'standard' | 'hard' | 'veryHard' | 'incrediblyHard';

// Level 4: the level-based DC is 19 (GM Core pg. 53, as dc-table.ts records it).
const LEVEL = 4;
const party = (size: number): Party => ({
    level: LEVEL,
    members: Array.from({ length: size }, (_, index) => ({ id: `pc${index + 1}`, name: `PC ${index + 1}` })),
});

/** Two options: the best one at `adjustment`, and an off-skill one at very hard that the estimate passes over. */
const options = (adjustment: Adjustment) => [
    optionInput('best', { dc: { kind: 'level', adjustment } }),
    optionInput('off', { dc: { kind: 'level', adjustment: 'veryHard' } }),
];
const obstacle = (
    id: string,
    ip: number,
    scope: 'group' | 'individual' = 'group',
    adjustment: Adjustment = 'standard',
) => ({
    id,
    name: id,
    scope,
    ip,
    options: options(adjustment),
});
const objective = (id: string, obstacles: string[], completion: CompletionInput = { kind: 'allObstacles' }) => ({
    id,
    name: id,
    obstacles,
    completion,
});
const track = (failAt: number, ...starts: number[]) => ({
    failAt,
    bands: starts.map((from) => ({ id: `band-${from}`, name: `${from}`, thresholds: [{ id: `at-${from}`, from }] })),
});

const estimate = (parts: Parts, size = 4, options = {}): FeasibilityEstimate =>
    estimateFeasibility(design(parts), party(size), options);
const objectiveOf = (result: FeasibilityEstimate, id: string) => {
    const found = result.objectives.find((entry) => entry.objective === id);
    if (!found) expect.fail(`no estimate for "${id}"`);
    return found;
};

// The guide's worked check (dc-guide.md section 4): 4 PCs, 10 IP, all group obstacles, core clock. Checks about 14
// (about 3.5 rounds), E[AP] about 0.45 x 14 + 3.5 = 9.8, fail at 20 is 2x E[AP]. The guide rounds as it goes, so the
// unrounded arithmetic lands near its figures rather than on them.
const workedCheck: Parts = {
    awareness: track(20, 0, 5),
    objectives: [objective('heist', ['a', 'b', 'c', 'd', 'e'])],
    obstacles: ['a', 'b', 'c', 'd', 'e'].map((id) => obstacle(id, 2)),
};

describe('estimateFeasibility reproduces the guide', () => {
    it('in its worked check: about 14 checks, 3.5 rounds and 9.8 AP, so failing at 20 is about 2x E[AP]', () => {
        const result = estimate(workedCheck);
        expect(result.checks).toBeCloseTo(14, 0);
        expect(result.rounds).toBeCloseTo(3.5, 0);
        expect(result.ap.fromChecks + result.ap.fromClock).toBeCloseTo(9.8, 0);
        expect(result.withoutEdgePoints.failAt.ratio).toBeCloseTo(2, 0);
        expect(result.withoutEdgePoints.thresholds.map(({ threshold }) => threshold)).toEqual(['at-0', 'at-5']);
        expect(result.withoutEdgePoints.thresholds[1].ratio).toBeCloseTo(0.5, 1);
    });

    it('in its rule of thumb: with 4 PCs, a 3 IP group obstacle takes about 1 round', () => {
        const result = estimate({ objectives: [objective('o', ['door'])], obstacles: [obstacle('door', 3)] });
        expect(result.rounds).toBeCloseTo(1, 0);
    });

    it('for an individual obstacle of N IP: about PCs x N / 0.7 checks', () => {
        const result = estimate({
            objectives: [objective('o', ['wall'])],
            obstacles: [obstacle('wall', 2, 'individual')],
        });
        expect(result.checks).toBeCloseTo((4 * 2) / 0.7);
        expect(result.obstacles[0]).toMatchObject({ obstacle: 'wall', earners: 4, ipPerEarner: 2 });
    });

    it('reads each obstacle at its best-fit DC, the lowest of its options', () => {
        const result = estimate({
            objectives: [objective('o', ['door'])],
            obstacles: [obstacle('door', 2, 'group', 'hard')],
        });
        expect(result.obstacles[0]).toMatchObject({ dc: 21, dcOffset: 2 });
        expect(result.obstacles[0].rates.ip).toBeCloseTo(0.6);
        expect(result.checks).toBeCloseTo(2 / 0.6);
    });

    it('leaves flat checks out of the best-fit DC, and reads an obstacle with no other option at the level DC', () => {
        const flat = (id: string, value: number) =>
            optionInput(id, { roll: { kind: 'flat' }, dc: { kind: 'fixed', value } });
        const result = estimate({
            objectives: [objective('o', ['lamp', 'luck'])],
            obstacles: [
                { ...obstacle('lamp', 2, 'group', 'hard'), options: [flat('wait', 5), ...options('hard')] },
                { ...obstacle('luck', 2), options: [flat('one', 5), flat('two', 11)] },
            ],
        });
        expect(result.obstacles.map(({ dcOffset, basis }) => ({ dcOffset, basis }))).toEqual([
            { dcOffset: 2, basis: 'bestFit' },
            { dcOffset: 0, basis: 'levelDc' },
        ]);
    });

    it('reads a Lore or a Strike only when the obstacle offers no skill, Perception or save', () => {
        const strike = optionInput('hit', { roll: { kind: 'strike' }, dc: { kind: 'fixed', value: 18 } });
        const lore = optionInput('know', {
            roll: { kind: 'lore', name: 'Lock Lore' },
            dc: { kind: 'level', adjustment: 'easy' },
        });
        const save = optionInput('brace', { roll: { kind: 'save', save: 'fortitude' } });
        const perception = optionInput('look', { roll: { kind: 'perception' } });
        const result = estimate({
            objectives: [objective('o', ['chain', 'lock', 'gap', 'hall', 'only-lore'])],
            obstacles: [
                { ...obstacle('chain', 2), options: [strike, ...options('hard')] },
                { ...obstacle('lock', 2), options: [lore, save] },
                { ...obstacle('gap', 2), options: [lore, perception] },
                { ...obstacle('hall', 2), options: [strike, lore] },
                { ...obstacle('only-lore', 2), options: [lore] },
            ],
        });
        expect(result.obstacles.map(({ dcOffset, basis }) => ({ dcOffset, basis }))).toEqual([
            { dcOffset: 2, basis: 'bestFit' },
            { dcOffset: 0, basis: 'bestFit' },
            { dcOffset: 0, basis: 'bestFit' },
            { dcOffset: -2, basis: 'loreOrStrike' },
            { dcOffset: -2, basis: 'loreOrStrike' },
        ]);
    });

    it('leaves out an option that is closed when the run begins', () => {
        const closed = optionInput('easy', {
            dc: { kind: 'level', adjustment: 'easy' },
            closedWhen: { kind: 'flag', flag: 'barred', value: true },
        });
        const parts = (initial: boolean): Parts => ({
            flags: [{ id: 'barred', label: 'Barred', initial }],
            objectives: [objective('o', ['door'])],
            obstacles: [{ ...obstacle('door', 2), options: [closed, ...options('hard')] }],
        });
        expect(estimate(parts(true)).obstacles[0].dcOffset).toBe(2);
        expect(estimate(parts(false)).obstacles[0].dcOffset).toBe(-2);
    });

    it('never lets one check earn more IP than the obstacle needs', () => {
        const easy = (id: string, ip: number, scope: 'group' | 'individual') => ({
            ...obstacle(id, ip, scope),
            options: [
                optionInput('trivial', { dc: { kind: 'fixed', value: 5 } }),
                optionInput('also', { dc: { kind: 'fixed', value: 5 } }),
            ],
        });
        const result = estimate({
            objectives: [objective('o', ['step', 'stair'])],
            obstacles: [easy('step', 1, 'individual'), easy('stair', 2, 'group')],
        });
        // 14 below the level DC, read at the widest offset (-10): 1.2 IP a check, but a 1 IP obstacle takes one.
        expect(result.obstacles[0].rates.ip).toBe(1);
        expect(result.obstacles[0].checks).toBeCloseTo(4);
        expect(result.obstacles[1].rates.ip).toBeCloseTo(1.2);
        expect(result.obstacles[1].checks).toBeCloseTo(2 / 1.2);
    });
});

describe('estimateFeasibility by completion kind', () => {
    const obstacles = [
        obstacle('easy-door', 2, 'group', 'easy'),
        obstacle('door', 2),
        obstacle('hard-door', 3, 'group', 'hard'),
        obstacle('wall', 1, 'individual'),
        obstacle('easy-wall', 1, 'individual', 'easy'),
    ];

    it('allObstacles counts every obstacle', () => {
        const result = estimate({ objectives: [objective('all', ['easy-door', 'hard-door'])], obstacles });
        expect(objectiveOf(result, 'all')).toMatchObject({ reachable: true, obstacles: ['easy-door', 'hard-door'] });
        expect(objectiveOf(result, 'all').checks).toBeCloseTo(2 / 0.8 + 3 / 0.6);
    });

    it('pickN counts the cheapest N obstacles', () => {
        const result = estimate({
            objectives: [objective('two', ['hard-door', 'door', 'easy-door'], { kind: 'pickN', count: 2 })],
            obstacles,
        });
        expect(objectiveOf(result, 'two').obstacles).toEqual(['easy-door', 'door']);
        expect(objectiveOf(result, 'two').checks).toBeCloseTo(2 / 0.8 + 2 / 0.7);
    });

    it('pickN that asks for more obstacles than it has is unreachable, and counts all it has', () => {
        const result = estimate({
            objectives: [objective('three', ['door', 'easy-door'], { kind: 'pickN', count: 3 })],
            obstacles,
        });
        expect(objectiveOf(result, 'three')).toMatchObject({ reachable: false, obstacles: ['easy-door', 'door'] });
    });

    it('eachPcAnyOne counts the cheapest individual obstacle once for each PC, and ignores group obstacles', () => {
        const result = estimate({
            objectives: [objective('in', ['wall', 'easy-wall', 'easy-door'], { kind: 'eachPcAnyOne' })],
            obstacles,
        });
        expect(objectiveOf(result, 'in').obstacles).toEqual(['easy-wall']);
        expect(objectiveOf(result, 'in').checks).toBeCloseTo(4 * (1 / 0.8));
    });

    it('eachPcAnyOne with no individual obstacle is unreachable', () => {
        const result = estimate({ objectives: [objective('in', ['door'], { kind: 'eachPcAnyOne' })], obstacles });
        expect(objectiveOf(result, 'in')).toMatchObject({ reachable: false, checks: 0, obstacles: [] });
    });

    it('ipTarget overcomes its required obstacles, then earns the rest of the scaled target the cheapest way', () => {
        const result = estimate({
            objectives: [
                objective('loot', ['hard-door', 'door', 'easy-door'], {
                    kind: 'ipTarget',
                    target: { base: 4, add: 1, beyond: 4 },
                    required: ['hard-door'],
                }),
            ],
            obstacles,
        });
        // 4 PCs: target 4. The required 3 IP door, then 1 more IP from the easy door.
        expect(objectiveOf(result, 'loot').obstacles).toEqual(['hard-door', 'easy-door']);
        expect(objectiveOf(result, 'loot').checks).toBeCloseTo(3 / 0.6 + 1 / 0.8);
    });

    it('ipTarget counts an individual obstacle once for each PC, as the run does', () => {
        const result = estimate({
            objectives: [objective('loot', ['wall', 'door'], { kind: 'ipTarget', target: 5 })],
            obstacles,
        });
        // The wall gives 4 IP for 4 x 1 / 0.7 checks; then 1 IP from the door.
        expect(objectiveOf(result, 'loot').checks).toBeCloseTo((4 * 1) / 0.7 + 1 / 0.7);
    });

    it('ipTarget needs every required obstacle even past the target, and is unreachable past what it offers', () => {
        const result = estimate({
            objectives: [
                objective('past', ['hard-door', 'door'], { kind: 'ipTarget', target: 1, required: ['hard-door'] }),
                objective('short', ['door'], { kind: 'ipTarget', target: 9 }),
            ],
            obstacles,
        });
        expect(objectiveOf(result, 'past')).toMatchObject({ reachable: true, obstacles: ['hard-door'] });
        expect(objectiveOf(result, 'past').checks).toBeCloseTo(3 / 0.6);
        expect(objectiveOf(result, 'short')).toMatchObject({ reachable: false, obstacles: ['door'] });
        expect(objectiveOf(result, 'short').checks).toBeCloseTo(2 / 0.7);
    });

    it('leaves out the objectives the chosen start option skips', () => {
        const parts: Parts = {
            startOptions: [{ id: 'inside-man', label: 'Inside man', skipObjectives: ['in'] }],
            objectives: [objective('in', ['wall'], { kind: 'eachPcAnyOne' }), objective('all', ['door'])],
            obstacles,
        };
        const skipped = estimate(parts, 4, { startOption: 'inside-man' });
        expect(objectiveOf(skipped, 'in')).toMatchObject({ skipped: true, checks: 0 });
        expect(skipped.checks).toBeCloseTo(2 / 0.7);
        expect(objectiveOf(estimate(parts), 'in').skipped).toBe(false);
    });
});

describe('estimateFeasibility of the expected AP', () => {
    // One PC on one 1 IP obstacle at the level DC: 1 / 0.7 checks, so as many rounds.
    const onePcOneCheck = (parts: Parts = {}) =>
        estimate({ objectives: [objective('o', ['door'])], obstacles: [obstacle('door', 1)], ...parts }, 1);

    it('adds AP from checks at each obstacle own rate, and the clock for every round, partial rounds pro rata', () => {
        const result = onePcOneCheck();
        expect(result.rounds).toBeCloseTo(1 / 0.7);
        expect(result.ap.fromChecks).toBeCloseTo(0.45 / 0.7);
        expect(result.ap.fromClock).toBeCloseTo(1 / 0.7);
    });

    it('follows the clock changes from their round on, and adds nothing when the clock is off', () => {
        const changed = onePcOneCheck({ clock: { changes: [{ fromRound: 2, amount: 3 }] } });
        expect(changed.ap.fromClock).toBeCloseTo(1 + 3 * (1 / 0.7 - 1));
        const off = onePcOneCheck({ clock: { enabled: false } });
        expect(off.ap.fromClock).toBe(0);
        expect(off.ap.total).toBeCloseTo(off.ap.fromChecks);
    });

    it('adds the starting AP of the chosen start option', () => {
        const result = onePcOneCheck({ startOptions: [{ id: 'warned', label: 'Warned', ap: 3 }] });
        expect(result.ap.fromStart).toBe(0);
        const warned = estimateFeasibility(
            design({
                objectives: [objective('o', ['door'])],
                obstacles: [obstacle('door', 1)],
                startOptions: [{ id: 'warned', label: 'Warned', ap: 3 }],
            }),
            party(1),
            { startOption: 'warned' },
        );
        expect(warned.ap.fromStart).toBe(3);
        expect(warned.ap.total).toBeCloseTo(result.ap.total + 3);
    });

    it('reports each complication: its checks if it happens, and whether the estimate reaches its trigger', () => {
        const complication = (id: string, extra: Record<string, unknown>) => ({
            id,
            name: id,
            options: options('standard'),
            ...extra,
        });
        const result = estimate({
            ...workedCheck,
            complications: [
                complication('porter', { triggers: [{ kind: 'thresholdFirstReached', threshold: 'at-5' }] }),
                complication('patrol', { triggers: [{ kind: 'round', round: 3 }], rollers: { kind: 'everyPc' } }),
                complication('late', { triggers: [{ kind: 'round', round: 9 }] }),
                complication('lock', { ip: 2, triggers: [{ kind: 'criticalFailure', obstacle: 'a' }] }),
                {
                    id: 'lamps',
                    name: 'lamps',
                    automaticResult: {},
                    triggers: [{ kind: 'thresholdEveryTime', threshold: 'at-0' }],
                },
                complication('spice', {}),
            ],
        });
        const read = result.complications.map(({ complication, checks, ap, expected }) => ({
            complication,
            checks,
            ap,
            expected,
        }));
        expect(read).toEqual([
            { complication: 'porter', checks: 1, ap: expect.closeTo(0.45), expected: true },
            { complication: 'patrol', checks: 4, ap: expect.closeTo(4 * 0.45), expected: true },
            { complication: 'late', checks: 1, ap: expect.closeTo(0.45), expected: false },
            {
                complication: 'lock',
                checks: expect.closeTo(2 / 0.7),
                ap: expect.closeTo((2 / 0.7) * 0.45),
                expected: false,
            },
            { complication: 'lamps', checks: 0, ap: 0, expected: true },
            { complication: 'spice', checks: 1, ap: expect.closeTo(0.45), expected: false },
        ]);
        expect(result.ap.complications).toBeCloseTo(0.45 + 4 * 0.45);
        expect(result.ap.total).toBeCloseTo(
            result.ap.fromChecks + result.ap.fromClock + result.ap.fromStart + result.ap.complications,
        );
    });

    it('takes about 1 AP off for each Edge Point, never more than the failures it could erase', () => {
        const result = estimate(workedCheck, 4, { edgePoints: 2 });
        expect(result.withEdgePoints.edgePoints).toBe(2);
        expect(result.withEdgePoints.expectedAp).toBeCloseTo(result.ap.total - 2);
        expect(result.withoutEdgePoints).toMatchObject({ edgePoints: 0, expectedAp: result.ap.total });
        const many = estimate(workedCheck, 4, { edgePoints: 50 });
        expect(many.withEdgePoints.expectedAp).toBeCloseTo(many.ap.total - many.ap.fromChecks);
    });
});

describe('estimateFeasibility against the thresholds', () => {
    it('gives each threshold and failAt as a ratio to E[AP], and the band the run is expected to finish in', () => {
        // E[AP] here is 10: 9 sits below it, and 2 Edge Points take it to 8, below 9.
        const result = estimate({ ...workedCheck, awareness: track(20, 0, 5, 9, 15) }, 4, { edgePoints: 2 });
        const { total } = result.ap;
        expect(result.withoutEdgePoints.thresholds.map(({ ratio }) => ratio)).toEqual([
            0,
            expect.closeTo(5 / total),
            expect.closeTo(9 / total),
            expect.closeTo(15 / total),
        ]);
        expect(result.withoutEdgePoints).toMatchObject({ band: 'band-9', reachesFailAt: false });
        expect(result.withEdgePoints).toMatchObject({ band: 'band-5', reachesFailAt: false });
        expect(result.withEdgePoints.failAt).toEqual({ ap: 20, ratio: expect.closeTo(20 / (total - 2)) });
    });

    it('says when the run is expected to reach failAt', () => {
        const result = estimate({ ...workedCheck, awareness: track(8, 0, 5) });
        expect(result.withoutEdgePoints.reachesFailAt).toBe(true);
    });

    it('gives no ratio, rather than an infinite one, when nothing is expected to add AP', () => {
        const result = estimate({ clock: { enabled: false }, awareness: track(10, 0, 5) });
        expect(result.ap.total).toBe(0);
        expect(result.withoutEdgePoints.thresholds.map(({ ratio }) => ratio)).toEqual([null, null]);
        expect(result.withoutEdgePoints.failAt.ratio).toBeNull();
        expect(result.withoutEdgePoints.band).toBe('band-0');
    });

    it('finishes in no band when the track starts above 0 and E[AP] stays below it', () => {
        const result = estimate({ clock: { enabled: false }, awareness: track(10, 5) });
        expect(result.withoutEdgePoints.band).toBeNull();
    });
});

describe('estimateFeasibility states its assumptions as data', () => {
    it('gives the rates it used for each DC offset, the guide constants and what it leaves out', () => {
        const result = estimate({
            objectives: [objective('o', ['door', 'hard-door'])],
            obstacles: [obstacle('door', 2), obstacle('hard-door', 2, 'group', 'hard')],
        });
        expect(result.assumptions).toMatchObject({
            levelDc: 19,
            ratesAtLevelDc: { ip: 0.7, ap: 0.45 },
            rateShiftPerTwoDc: 0.1,
            apPerEdgePoint: 1,
            thresholdTargets: { first: 0.5, second: 1, failAt: { tense: 1.5, standard: 2, forgiving: 2.5 } },
        });
        expect(result.assumptions.ratesByDcOffset).toEqual([
            { dcOffset: 0, ip: 0.7, ap: 0.45 },
            { dcOffset: 2, ip: expect.closeTo(0.6), ap: expect.closeTo(0.55) },
        ]);
        expect(result.assumptions.notModelled).toEqual(
            expect.arrayContaining(['aid', 'awarenessDcIncrease', 'authoredEffects', 'requirements']),
        );
        expect(result.assumptions.ownRules).toEqual([
            'flatChecksLeftOut',
            'loreAndStrikeOnlyWithoutOtherOptions',
            'closedOptionsLeftOut',
            'dcOffsetWithinAdjustmentTable',
            'noMoreIpThanNeeded',
            'cheapestObstaclesFirst',
            'fastestIpTowardTarget',
            'obstaclesCountedInPart',
            'changedClockRoundByRound',
            'complicationsAtReachedTriggers',
            'complicationChecksByRollers',
            'edgePointsEraseOnlyFailures',
        ]);
    });

    it('lists only the rates of the obstacles it counted', () => {
        const result = estimate({
            objectives: [objective('two', ['door', 'easy-door', 'hard-door'], { kind: 'pickN', count: 2 })],
            obstacles: [
                obstacle('door', 2),
                obstacle('easy-door', 2, 'group', 'easy'),
                obstacle('hard-door', 2, 'group', 'hard'),
            ],
        });
        expect(result.assumptions.ratesByDcOffset.map(({ dcOffset }) => dcOffset)).toEqual([-2, 0]);
    });
});

describe('estimateFeasibility stays sane', () => {
    it('never needs fewer checks for an eachPcAnyOne objective when the party grows', () => {
        const parts: Parts = {
            objectives: [objective('in', ['wall', 'easy-wall'], { kind: 'eachPcAnyOne' })],
            obstacles: [obstacle('wall', 1, 'individual'), obstacle('easy-wall', 2, 'individual', 'easy')],
        };
        const checks = [1, 2, 3, 4, 5, 6, 7, 8].map((size) => estimate(parts, size).checks);
        for (let index = 1; index < checks.length; index++)
            expect(checks[index]).toBeGreaterThanOrEqual(checks[index - 1]);
    });

    it('never lowers the expected AP when the DC tier goes up', () => {
        const tiers: Adjustment[] = ['easy', 'standard', 'hard', 'veryHard', 'incrediblyHard'];
        const totals = tiers.map(
            (tier) =>
                estimate({
                    objectives: [objective('o', ['door', 'wall'])],
                    obstacles: [obstacle('door', 3, 'group', tier), obstacle('wall', 1, 'individual', tier)],
                }).ap.total,
        );
        for (let index = 1; index < totals.length; index++)
            expect(totals[index]).toBeGreaterThanOrEqual(totals[index - 1]);
    });
});

describe('estimateFeasibility of the example design', () => {
    const journal = JSON.parse(
        readFileSync(new URL('../../../examples/example-infiltration.json', import.meta.url), 'utf8'),
    );
    const parsed = parseDesign(migrateDesign(journal.pages[0].system));
    const example = (): Design => {
        if (!parsed.ok) expect.fail('the example design does not parse');
        return parsed.design;
    };

    // By hand at level 4 (DC 19). Getting inside: every entry's best skill is at the level DC (the coal chute's Lore
    // is left out), 1 / 0.7 checks a PC. The ledger: the required strongroom door (3 IP, best skill standard) is
    // 3 / 0.7 checks, then the fastest IP left: the counting floor's easy Deception (0.8 IP a check, its flat check
    // left out), then the night clerks at the level DC (0.7; the cellar grate's Strike is left out, so it ties).
    it.each([
        [4, 4 / 0.7, 3 / 0.7 + 2 / 0.8],
        [5, 5 / 0.7, 3 / 0.7 + 2 / 0.8 + 1 / 0.7],
        [6, 6 / 0.7, 3 / 0.7 + 2 / 0.8 + 2 / 0.7],
    ])('for %i PCs', (size, getInside, reachTheLedger) => {
        const result = estimateFeasibility(example(), party(size));
        expect(objectiveOf(result, 'get-inside').checks).toBeCloseTo(getInside);
        expect(objectiveOf(result, 'reach-the-ledger').checks).toBeCloseTo(reachTheLedger);
        expect(result.checks).toBeCloseTo(getInside + reachTheLedger);
        expect(result.rounds).toBeCloseTo((getInside + reachTheLedger) / size);
        expect(result.withoutEdgePoints.failAt.ap).toBe(16);
    });

    it('for 4 PCs, expects the run to finish Roused, with three complications seen', () => {
        const result = estimateFeasibility(example(), party(4));
        const checks = 4 / 0.7 + 3 / 0.7 + 2 / 0.8;
        const fromChecks = (4 / 0.7) * 0.45 + (3 / 0.7) * 0.45 + 2.5 * 0.35;
        expect(result.ap.fromChecks).toBeCloseTo(fromChecks);
        expect(result.ap.fromClock).toBeCloseTo(checks / 4);
        // Past 7 AP the porter and the lamps have come; past round 3 the patrol, which every PC rolls against.
        expect(result.complications.filter(({ expected }) => expected).map(({ complication }) => complication)).toEqual(
            ['curious-porter', 'lamps-relit', 'watch-patrol'],
        );
        expect(result.ap.complications).toBeCloseTo(0.45 + 4 * 0.45);
        expect(result.ap.total).toBeCloseTo(fromChecks + checks / 4 + 0.45 + 4 * 0.45);
        expect(result.withoutEdgePoints).toMatchObject({ band: 'roused', reachesFailAt: false });
    });

    it('adds the starting AP of the house on edge', () => {
        const quiet = estimateFeasibility(example(), party(4));
        const onEdge = estimateFeasibility(example(), party(4), { startOption: 'house-on-edge' });
        expect(onEdge.ap.fromStart).toBe(3);
        expect(onEdge.ap.total).toBeGreaterThanOrEqual(quiet.ap.total + 3);
    });
});
