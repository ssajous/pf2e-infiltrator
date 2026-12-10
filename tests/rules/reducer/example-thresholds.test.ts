import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { migrateDesign } from '../../../src/rules/migrations';
import { reduce } from '../../../src/rules/reducer';
import { parseDesign } from '../../../src/rules/schema/design';
import {
    type Step,
    adjustAp,
    apReason,
    complicationGroupResolved,
    complicationResolved,
    edgePointGrant,
    endRound,
    logOf,
    opportunityResult,
    partyOf,
    result,
    start,
    timerEffectsApplied,
    undo,
} from './helpers';

const journal = JSON.parse(
    readFileSync(new URL('../../../examples/example-infiltration.json', import.meta.url), 'utf8'),
);
const parsed = parseDesign(migrateDesign(journal.pages[0].system));
if (!parsed.ok) throw new Error(`the example design does not parse: ${JSON.stringify(parsed.errors)}`);
const example = parsed.design;

// Four PCs of level 5, whose level-based DC is 20 (GM Core pg. 53, https://2e.aonprd.com/Rules.aspx?ID=2627).
const party = partyOf(4, 5);
const run = (...steps: Step[]) => reduce(example, party, logOf(...steps));
const waiting = (state: ReturnType<typeof run>) =>
    state.attention.map((item) => (item.kind === 'timer' ? item.timer : item.complication));

// The run below crosses every threshold of the example: 4, 7 (+1 DC), 10, 13 (+2 DC), and fails at 16.
const overheard = [
    start('quiet-night'),
    apReason('fight'),
    opportunityResult({ opportunity: 'listen-at-the-stair', degree: 'success' }),
];
const uneasy = [...overheard, apReason('fight'), apReason('fight')];
const hidden = [
    ...uneasy,
    complicationResolved({ complication: 'curious-porter', degree: 'success', pc: 'pc2' }),
    opportunityResult({ opportunity: 'hide-the-evidence', degree: 'success' }),
];
const lit = [...hidden, apReason('loud-noise'), apReason('loud-noise'), apReason('loud-noise')];
const snapped = [
    ...lit,
    complicationResolved({ complication: 'lamps-relit' }),
    result('strongroom-door', 'criticalFailure', { pc: 'pc1' }),
];
const roused = [...snapped, result('snapped-pick', 'success', { pc: 'pc1' }), apReason('alarm-bell')];
const counted = [...roused, complicationGroupResolved({ complication: 'roll-call', successes: 1, rollers: 4 })];
const late = [...counted, endRound(), endRound(), endRound()];

describe('the example design played through every threshold', () => {
    it('opens a gate with the opportunity that sets its flag, which then has succeeded', () => {
        const state = run(...overheard);
        expect(state.flags['password-known']).toBe(true);
        expect(state.ap.total).toBe(1);
        expect(state.obstacles['counting-floor'].status).toBe('open');
        expect(state.opportunities['listen-at-the-stair']).toMatchObject({
            available: false,
            unavailable: 'succeeded',
        });
        expect(state.log[2].changes).toEqual([
            { kind: 'flag', flag: 'password-known', value: true },
            { kind: 'ap', pool: 'visible', amount: -1 },
        ]);
    });

    it('triggers the first-time complication of the first threshold, which the track had announced', () => {
        expect(run(...overheard).awareness.track[1]).toMatchObject({ id: 'uneasy-1', firstTime: ['curious-porter'] });
        const state = run(...uneasy);
        expect(state.ap.total).toBe(5);
        expect(waiting(state)).toEqual(['curious-porter']);
        expect(state.log[4].changes).toEqual([
            { kind: 'ap', pool: 'visible', amount: 2 },
            { kind: 'thresholdReached', threshold: 'uneasy-1' },
            { kind: 'complicationTriggered', complication: 'curious-porter' },
        ]);
    });

    it('lets a once-per-fight opportunity reduce AP, but not below the band the house has reached', () => {
        expect(run(...uneasy).opportunities['hide-the-evidence'].available).toBe(true);
        const state = run(...hidden);
        expect(state.ap).toMatchObject({ total: 4, floor: 4 });
        expect(state.log[6].changes).toEqual([{ kind: 'ap', pool: 'visible', amount: -1 }]);
        expect(state.opportunities['hide-the-evidence']).toMatchObject({ available: false, unavailable: 'noFight' });
        expect(waiting(state)).toEqual([]);
    });

    it('raises complication DCs at the second threshold, and triggers the complication with no check', () => {
        const state = run(...lit);
        expect(state.ap.total).toBe(7);
        expect(state.awareness).toMatchObject({ threshold: 'uneasy-2', dcIncrease: 1 });
        expect(waiting(state)).toEqual(['lamps-relit']);
        expect(state.complications['curious-porter'].options['brush-off'].dc).toEqual({
            beforeIncrease: 20,
            value: 21,
        });
        expect(state.complications['lamps-relit'].blocked).toEqual([]);
    });

    it('applies the automatic result on resolving, and triggers a complication on a critical failure', () => {
        const state = run(...snapped);
        expect(state.log[10].changes).toEqual([
            { kind: 'complicationResolved', complication: 'lamps-relit' },
            { kind: 'bonusNote', text: '-1 circumstance penalty to Stealth checks until the end of the next round.' },
        ]);
        expect(state.ap.total).toBe(9);
        expect(state.complications['snapped-pick']).toMatchObject({
            active: true,
            pc: 'pc1',
            blocked: ['pc1'],
            ip: 0,
            need: 1,
        });
    });

    it('rouses the house: the jump, two timers and the group-scored complication, all from one event', () => {
        const state = run(...roused);
        expect(state.complications['snapped-pick']).toMatchObject({ active: false, timesResolved: 1 });
        expect(state.ap.total).toBe(10);
        expect(state.log[13].changes).toEqual([
            { kind: 'ap', pool: 'visible', amount: 1 },
            { kind: 'timerStarted', timer: 'watch-sergeant' },
            { kind: 'thresholdReached', threshold: 'roused-1' },
            { kind: 'timerStarted', timer: 'ledger-moved' },
            { kind: 'complicationTriggered', complication: 'roll-call' },
        ]);
        expect(state.timers).toMatchObject({
            'watch-sergeant': { status: 'running', roundsLeft: 3 },
            'ledger-moved': { status: 'running', roundsLeft: 4 },
        });
        expect(state.complications['roll-call'].blocked).toEqual(['pc1', 'pc2', 'pc3', 'pc4']);
        expect(state.awareness.jump).toEqual({ needsConfirmation: true });
    });

    it('scores the roll call for the party as one', () => {
        const state = run(...counted);
        expect(state.ap.total).toBe(11);
        expect(state.complications['roll-call']).toMatchObject({ active: false, blocked: [] });
        expect(state.log[14].changes).toEqual([
            // The degree the party was judged to have, for the log to say.
            { kind: 'complicationResolved', complication: 'roll-call', degree: 'failure' },
            { kind: 'ap', pool: 'visible', amount: 1 },
        ]);
    });

    it('closes the last-gasp opportunity once the party holds an Edge Point', () => {
        expect(run(...counted).opportunities['last-gasp-distraction'].available).toBe(true);
        const held = run(...counted, edgePointGrant({ name: 'Pass', playerText: '', gmTruth: '', kind: 'good' }));
        expect(held.opportunities['last-gasp-distraction']).toMatchObject({
            available: false,
            unavailable: 'requirements',
        });
    });

    it('reaches the last threshold on the clock, skips a complication the house is past, and fires a timer', () => {
        const state = run(...late);
        expect(state).toMatchObject({ round: 4, ap: { total: 14 }, failed: false });
        expect(state.awareness).toMatchObject({ threshold: 'roused-2', dcIncrease: 2 });
        expect(state.awareness.track.every((step) => step.reached)).toBe(true);
        expect(state.complications['watch-patrol'].timesTriggered).toBe(0);
        expect(state.timers).toMatchObject({
            'watch-sergeant': { status: 'fired' },
            'ledger-moved': { status: 'running', roundsLeft: 1 },
        });
        expect(waiting(state)).toEqual(['watch-sergeant']);
    });

    it('fails when the GM applies what the fired timer brings', () => {
        const fired = run(...late).timers['watch-sergeant'];
        if (fired.status !== 'fired') expect.fail('the timer has not fired');
        const state = run(...late, timerEffectsApplied('watch-sergeant', fired.startedBy));
        expect(state).toMatchObject({ failed: true, succeeded: false, ap: { total: 16 } });
        expect(state.attention).toEqual([]);
        expect(state.orphans).toEqual([]);
        expect(JSON.parse(JSON.stringify(state))).toStrictEqual(state);
    });
});

describe('reduce as a pure function over every kind of state', () => {
    // A held Edge Point, a complication waiting on a PC and a fired timer, all at once.
    const steps = [
        ...snapped,
        edgePointGrant({ name: 'Pass', playerText: '', gmTruth: '', kind: 'good' }),
        apReason('alarm-bell'),
        endRound(),
        endRound(),
        endRound(),
    ];

    function deepFreeze<Value>(value: Value): Value {
        if (typeof value === 'object' && value !== null) Object.values(value).forEach(deepFreeze);
        return Object.freeze(value);
    }

    it('changes nothing it is given and returns plain data that survives JSON', () => {
        const state = reduce(
            deepFreeze(structuredClone(example)),
            deepFreeze(partyOf(4, 5)),
            deepFreeze(logOf(...steps)),
        );
        expect(state.edgePoints).toHaveLength(1);
        expect(state.complications['snapped-pick']).toMatchObject({ active: true, pc: 'pc1' });
        expect(state.attention).toContainEqual(expect.objectContaining({ kind: 'timer', timer: 'watch-sergeant' }));
        expect(JSON.parse(JSON.stringify(state))).toStrictEqual(state);
    });
});

describe('undoing the event that crossed a threshold', () => {
    const log = logOf(start('quiet-night'), adjustAp('visible', 10), endRound());

    it('takes back the timers it started and the complications it triggered, all at once', () => {
        const crossed = reduce(example, party, log);
        expect(crossed.timers['watch-sergeant']).toMatchObject({ status: 'running', roundsLeft: 2 });
        expect(waiting(crossed)).toEqual(['curious-porter', 'lamps-relit', 'roll-call']);

        const undone = reduce(example, party, undo(log, 'e2'));
        expect(undone.timers).toEqual({ 'watch-sergeant': { status: 'idle' }, 'ledger-moved': { status: 'idle' } });
        expect(undone.attention).toEqual([]);
        expect(undone.awareness.track.map((step) => step.reached)).toEqual([true, false, false, false, false]);
        expect(Object.values(undone.complications).every(({ timesTriggered }) => timesTriggered === 0)).toBe(true);
    });
});
