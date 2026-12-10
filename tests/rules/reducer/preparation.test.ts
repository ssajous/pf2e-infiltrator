import { describe, expect, it } from 'vitest';
import { preparationResultEvent } from '../../../src/rules/events';
import { withGrantSnapshot } from '../../../src/rules/grants';
import { reduce } from '../../../src/rules/reducer';
import { design as designOf, optionInput } from '../helpers';
import {
    type Step,
    extraDay,
    jump,
    logOf,
    partyOf,
    phaseChange,
    play,
    preparationResult,
    start,
    undo,
} from './helpers';

const ap = (amount: number, pool?: 'hidden') => ({ kind: 'ap' as const, amount, ...(pool && { pool }) });
const grant = (edgePoint: string | object) => ({ kind: 'grantEdgePoint' as const, edgePoint: edgePoint as never });
const plan = { name: 'Floor Plan', playerText: 'A sketch', gmTruth: 'Accurate', kind: 'good' as const };
const falsePlan = { ...plan, gmTruth: 'Out of date', kind: 'cursed' as const };

const design = {
    edgeLibrary: [
        { id: 'plan', ...plan },
        { id: 'false-plan', ...falsePlan },
    ],
    preparation: {
        limits: { perPc: 1, perParty: 3 },
        extraDays: [{ id: 'second-day', gmText: 'People talk', effects: [ap(1, 'hidden')] }],
        activities: [
            {
                id: 'scout',
                name: 'Scout',
                traits: ['downtime', 'secret'],
                options: [optionInput('watch'), optionInput('walk', { onSuccess: [ap(1)] })],
                maxAttempts: 2,
                results: {
                    success: { playerText: 'You have a plan.', effects: [grant('plan')] },
                    failure: { effects: [ap(1)] },
                    criticalFailure: { effects: [ap(2), grant('false-plan')], fakeAs: 'success' as const },
                },
            },
            {
                id: 'bribe',
                name: 'Bribe',
                requirements: {
                    text: 'A plan to show',
                    condition: { kind: 'activitySucceeded' as const, activity: 'scout' },
                },
                options: [optionInput('pay')],
                results: { success: { effects: [grant({ name: 'Pass' })] } },
            },
            { id: 'gossip', name: 'Gossip', options: [optionInput('chat')] },
        ],
    },
};
const by = (
    activity: string,
    pc: string,
    degree: 'criticalSuccess' | 'success' | 'failure' | 'criticalFailure',
    option?: string,
) => preparationResult({ activity, degree, pc, option });
const prep = (steps: Step[], party = partyOf(4)) => play(design, steps, party).preparation;

describe('preparation before anything is attempted', () => {
    it('is open, on its first day, with nothing attempted', () => {
        expect(prep([], partyOf(2))).toEqual({
            locked: false,
            days: 1,
            attempts: 0,
            attemptsLeft: 3,
            partyLimit: 3,
            pcs: { pc1: { attempts: 0, attemptsLeft: 1 }, pc2: { attempts: 0, attemptsLeft: 1 } },
            activities: {
                scout: {
                    available: true,
                    attempts: 0,
                    attemptsLeft: 2,
                    attemptedBy: [],
                    succeeded: false,
                    results: [],
                    options: {
                        watch: { dc: { beforeIncrease: 20, value: 20 }, difficulty: 'none', closed: false },
                        walk: { dc: { beforeIncrease: 20, value: 20 }, difficulty: 'none', closed: false },
                    },
                },
                bribe: expect.objectContaining({ available: false, unavailable: 'requirements', attempts: 0 }),
                gossip: expect.objectContaining({ available: true, attempts: 0 }),
            },
            extraDays: { 'second-day': { taken: false } },
        });
        expect('attemptsLeft' in prep([]).activities.gossip).toBe(false);
    });

    it('has no limits to count against when the design sets none', () => {
        const free = play(
            { preparation: { activities: [{ id: 'scout', name: 'Scout' }] } },
            [],
            partyOf(1),
        ).preparation;
        expect('attemptsLeft' in free).toBe(false);
        expect('partyLimit' in free).toBe(false);
        expect(free.pcs).toEqual({ pc1: { attempts: 0 } });
    });
});

describe('a preparation result', () => {
    it('applies the effects of its result, and gives an Edge Point it grants to the PC who rolled', () => {
        const state = play(design, [by('scout', 'pc2', 'success')]);
        expect(state.edgePoints).toEqual([
            expect.objectContaining({ id: 'e1-1', edgePoint: plan, libraryId: 'plan', holder: 'pc2' }),
        ]);
        expect(state.log[0].changes).toEqual([{ kind: 'edgePointGranted', edgePoint: 'e1-1' }]);
    });

    it('sends its Awareness Points to the hidden pool, whatever pool the effect names', () => {
        const state = play(design, [by('scout', 'pc1', 'failure')]);
        expect(state.ap).toMatchObject({ visible: 0, hidden: 1 });
        expect(state.log[0].changes).toEqual([{ kind: 'ap', pool: 'hidden', amount: 1 }]);
    });

    it('sends the Awareness Points of the option a success named to the hidden pool too', () => {
        const state = play(design, [by('scout', 'pc1', 'success', 'walk')]);
        expect(state.ap).toMatchObject({ visible: 0, hidden: 1 });
    });

    it('sends a jump to the hidden pool too, so that no Awareness Point of a preparation result is visible', () => {
        const bands = [
            { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
            { id: 'uneasy', name: 'Uneasy', thresholds: [{ id: 'uneasy-1', from: 4 }] },
            { id: 'roused', name: 'Roused', thresholds: [{ id: 'roused-1', from: 9 }] },
        ];
        const jumps = {
            failure: { effects: [{ kind: 'jumpToNextBand' as const }] },
            criticalFailure: { effects: [{ kind: 'jumpToBand' as const, band: 'roused' }] },
        };
        const noisy = {
            awareness: { failAt: 20, bands },
            preparation: {
                activities: [{ id: 'scout', name: 'Scout', options: [optionInput('watch')], results: jumps }],
            },
        };
        const next = play(noisy, [by('scout', 'pc1', 'failure')]);
        expect(next.ap).toMatchObject({ visible: 0, hidden: 4, total: 4 });
        expect(next.log[0].changes[0]).toEqual({ kind: 'ap', pool: 'hidden', amount: 4 });
        const named = play(noisy, [by('scout', 'pc1', 'criticalFailure')]);
        expect(named.ap).toMatchObject({ visible: 0, hidden: 9, total: 9 });
    });

    it('does not count a jump made while preparing toward one jump per encounter', () => {
        const strict = {
            awareness: {
                failAt: 20,
                jump: { oncePerEncounter: true },
                bands: [
                    { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
                    { id: 'uneasy', name: 'Uneasy', thresholds: [{ id: 'uneasy-1', from: 4 }] },
                    { id: 'roused', name: 'Roused', thresholds: [{ id: 'roused-1', from: 9 }] },
                ],
            },
            preparation: {
                activities: [
                    {
                        id: 'scout',
                        name: 'Scout',
                        options: [optionInput('watch')],
                        results: { failure: { effects: [{ kind: 'jumpToNextBand' as const }] } },
                    },
                ],
            },
        };
        const prepared = [by('scout', 'pc1', 'failure'), phaseChange('infiltration'), start()];
        const begun = play(strict, prepared);
        expect(begun.ap.total).toBe(4);
        expect(begun.awareness.jump.needsConfirmation).toBe(false);
        expect(play(strict, [...prepared, jump('roused')]).awareness.jump.needsConfirmation).toBe(true);
    });

    it('keeps the true degree and the degree the players are shown', () => {
        const { results } = prep([by('scout', 'pc1', 'criticalFailure', 'watch'), by('scout', 'pc2', 'failure')])
            .activities.scout;
        expect(results).toEqual([
            { event: 'e1', pc: 'pc1', degree: 'criticalFailure', shown: 'success', option: 'watch' },
            { event: 'e2', pc: 'pc2', degree: 'failure', shown: 'failure' },
        ]);
    });

    it('counts as a success only by its true degree', () => {
        const faked = prep([by('scout', 'pc1', 'criticalFailure')]);
        expect(faked.activities.scout.succeeded).toBe(false);
        expect(faked.activities.bribe).toMatchObject({ available: false, unavailable: 'requirements' });
        const real = prep([by('scout', 'pc1', 'success')]);
        expect(real.activities.scout.succeeded).toBe(true);
        expect(real.activities.bribe.available).toBe(true);
    });

    it('still applies when the activity is not available, since availability is a hint to the GM', () => {
        const state = play(design, [by('bribe', 'pc1', 'success')]);
        expect(state.edgePoints).toHaveLength(1);
        expect(state.preparation.activities.bribe.attempts).toBe(1);
    });

    it('is taken back whole when it is undone: the hidden AP, the Edge Point and the attempt', () => {
        const log = logOf(by('scout', 'pc1', 'criticalFailure'));
        const applied = reduce(designOf(design), partyOf(), log);
        expect(applied.ap.hidden).toBe(2);
        expect(applied.edgePoints).toHaveLength(1);
        const undone = reduce(designOf(design), partyOf(), undo(log, 'e1'));
        expect(undone.ap.hidden).toBe(0);
        expect(undone.edgePoints).toEqual([]);
        expect(undone.preparation.activities.scout).toMatchObject({ attempts: 0, results: [], attemptedBy: [] });
        expect(undone.preparation.pcs.pc1).toEqual({ attempts: 0, attemptsLeft: 1 });
    });

    it('gives the Edge Point it recorded to the PC who rolled, and keeps it when the activity is removed', () => {
        const event = preparationResultEvent(
            { id: 'e1', seq: 1, time: 1, user: 'gm' },
            { activity: 'scout', degree: 'success', pc: 'pc3' },
        );
        const recorded = withGrantSnapshot(designOf(design), partyOf(), {}, event);
        const origin = { element: 'scout', list: 'result:success', grant: 0 };
        expect(recorded.granted).toEqual([{ id: 'e1-1', edgePoint: plan, libraryId: 'plan', origin }]);

        const without = {
            ...design,
            preparation: { ...design.preparation, activities: [design.preparation.activities[2]] },
        };
        const state = reduce(designOf(without), partyOf(), { e1: recorded });
        expect(state.orphans).toHaveLength(1);
        expect(state.edgePoints).toEqual([expect.objectContaining({ id: 'e1-1', edgePoint: plan, holder: 'pc3' })]);
    });
});

describe('attempts and limits', () => {
    it('counts the attempts on an activity and who made them', () => {
        const { scout } = prep([by('scout', 'pc1', 'failure'), by('scout', 'pc3', 'success')]).activities;
        expect(scout).toMatchObject({ attempts: 2, attemptsLeft: 0, attemptedBy: ['pc1', 'pc3'] });
    });

    it('runs an activity out at its most attempts, for the whole party', () => {
        expect(prep([by('scout', 'pc1', 'failure')]).activities.scout).toMatchObject({
            available: true,
            attemptsLeft: 1,
        });
        const out = prep([by('scout', 'pc1', 'failure'), by('scout', 'pc2', 'failure')]).activities.scout;
        expect(out).toMatchObject({ available: false, unavailable: 'attempts', attemptsLeft: 0 });
    });

    it('counts each PC against the limit for one PC', () => {
        const { pcs } = prep([by('scout', 'pc1', 'failure'), by('gossip', 'pc1', 'success')], partyOf(2));
        expect(pcs).toEqual({ pc1: { attempts: 2, attemptsLeft: 0 }, pc2: { attempts: 0, attemptsLeft: 1 } });
    });

    it('closes every activity when the party has used its limit', () => {
        const state = prep([
            by('gossip', 'pc1', 'success'),
            by('gossip', 'pc2', 'success'),
            by('gossip', 'pc3', 'success'),
        ]);
        expect(state).toMatchObject({ attempts: 3, attemptsLeft: 0 });
        expect(state.activities.gossip).toMatchObject({ available: false, unavailable: 'partyLimit' });
        expect(state.activities.scout).toMatchObject({ available: false, unavailable: 'partyLimit' });
    });

    it('does not count an attempt with no PC against any PC', () => {
        const state = prep([preparationResult({ activity: 'gossip', degree: 'success' })]);
        expect(state.attempts).toBe(1);
        expect(state.activities.gossip.attemptedBy).toEqual([]);
        expect(state.pcs.pc1.attempts).toBe(0);
    });
});

describe('an extra day', () => {
    it('applies what it costs, to the pool its effects name, and is marked taken', () => {
        const state = play(design, [extraDay('second-day')]);
        expect(state.ap).toMatchObject({ visible: 0, hidden: 1 });
        expect(state.preparation.extraDays).toEqual({ 'second-day': { taken: true } });
        expect(state.log[0].changes).toEqual([
            { kind: 'extraDayTaken', extraDay: 'second-day' },
            { kind: 'ap', pool: 'hidden', amount: 1 },
        ]);
    });

    it('gives the party and each PC the limits of one more day', () => {
        const used = [by('gossip', 'pc1', 'success'), by('gossip', 'pc2', 'success'), by('gossip', 'pc3', 'success')];
        const state = prep([...used, extraDay('second-day')]);
        expect(state).toMatchObject({ days: 2, attempts: 3, attemptsLeft: 3, partyLimit: 6 });
        expect(state.pcs.pc1).toEqual({ attempts: 1, attemptsLeft: 1 });
        expect(state.activities.gossip.available).toBe(true);
    });

    it('keeps the limit over the days taken when an attempt goes past it', () => {
        const over = [1, 2, 3, 4].map((n) => by('gossip', `pc${n}`, 'success'));
        expect(prep(over)).toMatchObject({ attempts: 4, attemptsLeft: 0, partyLimit: 3 });
    });

    it('is taken once', () => {
        const state = play(design, [extraDay('second-day'), extraDay('second-day')]);
        expect(state.ap.hidden).toBe(1);
        expect(state.preparation.days).toBe(2);
        expect(state.log[1].changes).toEqual([]);
    });

    it('is an orphan when the design no longer has it', () => {
        const without = { ...design, preparation: { ...design.preparation, extraDays: [] } };
        const state = play(without, [extraDay('second-day')]);
        expect(state.orphans[0].missing).toEqual({ expected: ['extraDay'], id: 'second-day' });
        expect(state.preparation.days).toBe(1);
    });
});

describe('the end of preparation', () => {
    it('locks preparation when the infiltration starts, and when the GM changes the phase', () => {
        expect(prep([]).locked).toBe(false);
        expect(prep([start()]).locked).toBe(true);
        expect(prep([phaseChange('infiltration')]).locked).toBe(true);
        expect(prep([start(), phaseChange('preparation')]).locked).toBe(false);
    });

    it('is locked from the first for a design with nothing to prepare', () => {
        expect(play({}, []).preparation).toEqual({
            locked: true,
            days: 1,
            attempts: 0,
            pcs: { pc1: { attempts: 0 }, pc2: { attempts: 0 }, pc3: { attempts: 0 }, pc4: { attempts: 0 } },
            activities: {},
            extraDays: {},
        });
    });
});
