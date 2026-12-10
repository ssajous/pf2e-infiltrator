import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { migrateDesign } from '../../../src/rules/migrations';
import { reduce } from '../../../src/rules/reducer';
import { parseDesign } from '../../../src/rules/schema/design';
import { type Step, endRound, flagChange, logOf, partyOf, result, start } from './helpers';

const journal = JSON.parse(
    readFileSync(new URL('../../../examples/example-infiltration.json', import.meta.url), 'utf8'),
);
const parsed = parseDesign(migrateDesign(journal.pages[0].system));
if (!parsed.ok) throw new Error(`the example design does not parse: ${JSON.stringify(parsed.errors)}`);
const example = parsed.design;

// Four PCs of level 5, whose level-based DC is 20 (GM Core pg. 53, https://2e.aonprd.com/Rules.aspx?ID=2627).
const party = partyOf(4, 5);
const run = (...steps: Step[]) => reduce(example, party, logOf(...steps));
const by = (obstacle: string, pc: string, degree: 'success' | 'failure' = 'success') =>
    result(obstacle, degree, { pc });

describe('the example design played to success', () => {
    const everyoneInside = [
        start('quiet-night'),
        by('wharf-door', 'pc1'),
        by('roof-skylight', 'pc2'),
        by('coal-chute', 'pc3'),
        by('wharf-door', 'pc4', 'failure'),
        by('wharf-door', 'pc4'),
        endRound(),
    ];
    const pastTheFloor = [
        ...everyoneInside,
        flagChange('password-known', true),
        result('counting-floor', 'criticalSuccess'),
    ];
    const ledgerInHand = [
        ...pastTheFloor,
        result('strongroom-door', 'success', { option: 'force-the-hinges' }),
        result('strongroom-door', 'criticalSuccess', { option: 'pick-the-lock' }),
    ];

    it('begins preparing, with nothing known and every way in open', () => {
        const state = run();
        expect(state).toMatchObject({
            phase: 'preparation',
            succeeded: false,
            failed: false,
            started: false,
            round: 1,
        });
        expect(state.obstacles['wharf-door'].status).toBe('open');
        expect(state.obstacles['counting-floor']).toMatchObject({ status: 'locked', lock: { by: 'requirements' } });
        expect(state.obstacles['strongroom-door']).toMatchObject({
            status: 'locked',
            lock: { by: 'requirements' },
            need: 3,
        });
        expect(state.objectives['reach-the-ledger']).toMatchObject({
            progress: 0,
            target: 5,
            missingRequired: ['strongroom-door'],
        });
    });

    it('gets each PC inside by a way of their own', () => {
        const state = run(...everyoneInside);
        expect(state.objectives['get-inside']).toMatchObject({
            complete: true,
            progress: 4,
            target: 4,
            pcs: { pc1: true, pc2: true, pc3: true, pc4: true },
        });
        expect(state).toMatchObject({
            phase: 'infiltration',
            round: 2,
            ap: { visible: 2, hidden: 0, total: 2 },
            succeeded: false,
            failed: false,
        });
        expect(state.obstacles['wharf-door'].pcs).toMatchObject({
            pc1: { done: true },
            pc2: { done: false },
            pc4: { done: true },
        });
    });

    it('opens the strongroom door once the gated counting floor is crossed', () => {
        expect(run(...everyoneInside).obstacles['counting-floor'].status).toBe('locked');
        const state = run(...pastTheFloor);
        expect(state.obstacles['counting-floor'].status).toBe('overcome');
        expect(state.obstacles['strongroom-door'].status).toBe('open');
        expect(state.obstacles['strongroom-door'].options['pick-the-lock'].dc).toEqual({
            beforeIncrease: 22,
            value: 22,
        });
    });

    it('drops the lock DC after the first success on the door, and pays for the loud option', () => {
        const state = run(...ledgerInHand.slice(0, -1));
        expect(state.obstacles['strongroom-door'].options['pick-the-lock']).toMatchObject({
            dc: { beforeIncrease: 20, value: 20 },
            difficulty: 'none',
        });
        expect(state.log.at(-1)?.changes).toEqual([
            { kind: 'ip', obstacle: 'strongroom-door', amount: 1 },
            { kind: 'ap', pool: 'visible', amount: 1 },
        ]);
    });

    it('succeeds with the IP target met, the required door open and the house still calm', () => {
        const state = run(...ledgerInHand);
        expect(state.objectives['reach-the-ledger']).toMatchObject({
            complete: true,
            progress: 5,
            target: 5,
            missingRequired: [],
        });
        expect(state).toMatchObject({ succeeded: true, failed: false });
        expect(state.ap.total).toBe(3);
        expect(state.awareness).toMatchObject({ band: 'calm', dcIncrease: 0 });
        expect(state.orphans).toEqual([]);
        expect(state.log.at(-1)?.changes).toEqual([
            { kind: 'ip', obstacle: 'strongroom-door', amount: 2 },
            { kind: 'obstacleOvercome', obstacle: 'strongroom-door' },
            { kind: 'objectiveComplete', objective: 'reach-the-ledger' },
        ]);
        expect(JSON.parse(JSON.stringify(state))).toStrictEqual(state);
    });
});

describe('the example design played to failure', () => {
    const blown = [start('house-on-edge'), flagChange('grate-blown', true)];
    const sixRounds = Array.from({ length: 6 }, () => endRound());

    it('starts on edge: 3 AP that effects cannot remove, and the wharf door locked', () => {
        const state = run(start('house-on-edge'));
        expect(state).toMatchObject({
            startOption: 'house-on-edge',
            ap: { visible: 3, floor: 3 },
            flags: { 'house-warned': true },
        });
        expect(state.obstacles['wharf-door']).toMatchObject({ status: 'locked', lock: { by: 'requirements' } });
    });

    it('blows the grate: the obstacle is overcome at once and the house is roused', () => {
        const state = run(...blown);
        expect(state.obstacles['cellar-grate']).toMatchObject({ status: 'overcome', ip: 0 });
        expect(state.ap).toMatchObject({ visible: 10, total: 10, floor: 10 });
        expect(state.awareness).toMatchObject({
            band: 'roused',
            threshold: 'roused-1',
            highestBand: 'roused',
            dcIncrease: 1,
        });
        expect('target' in state.awareness.jump).toBe(false);
        expect(state.obstacles['night-clerks'].status).toBe('closed');
        expect(state.obstacles['strongroom-door'].status).toBe('open');
        expect(state.obstacles['strongroom-door'].options['pick-the-lock'].dc).toEqual({
            beforeIncrease: 22,
            value: 23,
        });
        expect(state.log[1].changes).toEqual([
            { kind: 'flag', flag: 'grate-blown', value: true },
            { kind: 'ap', pool: 'visible', amount: 7 },
            { kind: 'obstacleOvercome', obstacle: 'cellar-grate' },
            { kind: 'thresholdReached', threshold: 'uneasy-1' },
            { kind: 'thresholdReached', threshold: 'uneasy-2' },
            { kind: 'thresholdReached', threshold: 'roused-1' },
            { kind: 'timerStarted', timer: 'watch-sergeant' },
            { kind: 'timerStarted', timer: 'ledger-moved' },
            { kind: 'complicationTriggered', complication: 'curious-porter' },
            { kind: 'complicationTriggered', complication: 'lamps-relit' },
            { kind: 'complicationTriggered', complication: 'roll-call' },
        ]);
    });

    it('fails when the clock carries the total to the failure threshold', () => {
        expect(run(...blown, ...sixRounds.slice(0, 5)).failed).toBe(false);
        const state = run(...blown, ...sixRounds);
        expect(state).toMatchObject({ failed: true, succeeded: false, round: 7, ap: { total: 16 } });
        expect(state.awareness).toMatchObject({ threshold: 'roused-2', dcIncrease: 2, failAt: 16 });
    });

    it('runs the clock faster from round 7, and keeps counting after the failure', () => {
        expect(run(...blown, ...sixRounds).clock).toEqual({ paused: false, nextAmount: 2 });
        expect(run(...blown, ...sixRounds, endRound()).ap.total).toBe(18);
    });
});
