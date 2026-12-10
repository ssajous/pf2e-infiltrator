import { describe, expect, it } from 'vitest';
import { reduce } from '../../../src/rules/reducer';
import { design as designOf, optionInput, twoOptions } from '../helpers';
import { adjustAp, apReason, edgePointGrant, logOf, opportunityResult, partyOf, play, undo } from './helpers';

const ap = (amount: number) => ({ kind: 'ap' as const, amount });
const design = {
    flags: [{ id: 'key', label: 'Key' }],
    awareness: {
        failAt: 30,
        bands: [
            { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
            { id: 'roused', name: 'Roused', thresholds: [{ id: 'roused-1', from: 5, dcIncrease: 2 }] },
        ],
        dcIncreaseAppliesTo: 'obstaclesAndComplications' as const,
        reasons: [
            { id: 'fight', label: 'Fight', effects: [], fight: true },
            { id: 'noise', label: 'Noise', effects: [ap(1)] },
        ],
    },
    opportunities: [
        {
            id: 'keys',
            name: 'Keys',
            options: [optionInput('lift', { onSuccess: [ap(1)] }), optionInput('ask')],
            results: {
                success: { effects: [{ kind: 'setFlag' as const, flag: 'key' }] },
                failure: { effects: [ap(2)] },
            },
        },
        {
            id: 'distract',
            name: 'Distract',
            options: twoOptions(),
            results: { success: { effects: [ap(-1)] } },
            availability: 'repeatable' as const,
        },
        { id: 'listen', name: 'Listen', options: twoOptions(), availability: 'untilSuccess' as const },
        { id: 'hide', name: 'Hide', options: twoOptions(), availability: 'oncePerFight' as const },
        {
            id: 'gift',
            name: 'Gift',
            automaticResult: { effects: [{ kind: 'grantEdgePoint' as const, edgePoint: { name: 'Rope' } }] },
        },
        {
            id: 'gasp',
            name: 'Last Gasp',
            options: twoOptions(),
            availability: 'repeatable' as const,
            requirements: { text: 'No Edge Points left', condition: { kind: 'unspentEdgePoints' as const, equals: 0 } },
        },
    ],
};
const use = (
    opportunity: string,
    degree?: 'criticalSuccess' | 'success' | 'failure' | 'criticalFailure',
    option?: string,
) => opportunityResult({ opportunity, degree, option });
const of = (id: string, steps: Parameters<typeof play>[1]) => play(design, steps).opportunities[id];

describe('an opportunity before it is used', () => {
    it('is available, unused, with its options resolved and no DC increase', () => {
        expect(of('keys', [adjustAp('visible', 5)])).toEqual({
            available: true,
            timesUsed: 0,
            succeeded: false,
            fightSinceLastUse: false,
            options: {
                lift: { dc: { beforeIncrease: 20, value: 20 }, difficulty: 'none', closed: false },
                ask: { dc: { beforeIncrease: 20, value: 20 }, difficulty: 'none', closed: false },
            },
        });
    });
});

describe('an opportunity result', () => {
    it('applies the effects of the result in the same entry and counts the use', () => {
        const state = play(design, [use('keys', 'success')]);
        expect(state.flags.key).toBe(true);
        expect(state.opportunities.keys).toMatchObject({ timesUsed: 1, succeeded: true });
        expect(state.log[0].changes).toEqual([{ kind: 'flag', flag: 'key', value: true }]);
    });

    it('applies only what the design gives: a failure costs what its result says and no more', () => {
        expect(play(design, [use('keys', 'failure')]).ap.total).toBe(2);
        expect(play(design, [use('listen', 'criticalFailure')]).ap.total).toBe(0);
    });

    it('applies the effects of the option a success named, and remembers the success on it', () => {
        const state = play(design, [use('keys', 'success', 'lift')]);
        expect(state.ap.total).toBe(1);
        expect(play(design, [use('keys', 'failure', 'lift')]).ap.total).toBe(2);
    });

    it('applies the automatic result of an opportunity with no check', () => {
        const state = play(design, [use('gift')]);
        expect(state.edgePoints.map(({ id, edgePoint }) => [id, edgePoint.name])).toEqual([['e1-1', 'Rope']]);
        expect(state.opportunities.gift).toMatchObject({ timesUsed: 1, succeeded: false });
    });

    it('still applies when the opportunity is not available, since availability is a hint to the GM', () => {
        const state = play(design, [use('keys', 'failure'), use('keys', 'failure')]);
        expect(state.ap.total).toBe(4);
        expect(state.opportunities.keys.timesUsed).toBe(2);
    });

    it('is taken back when its event is undone', () => {
        const log = logOf(use('keys', 'success'));
        const state = reduce(designOf(design), partyOf(), undo(log, 'e1'));
        expect(state.opportunities.keys).toMatchObject({ available: true, timesUsed: 0, succeeded: false });
        expect(state.flags.key).toBe(false);
    });
});

describe('availability', () => {
    it('ends after one attempt for an opportunity that comes once, whatever the result', () => {
        expect(of('keys', [use('keys', 'failure')])).toMatchObject({ available: false, unavailable: 'used' });
    });

    it('never ends for a repeatable opportunity', () => {
        const state = of('distract', [use('distract', 'success'), use('distract', 'failure')]);
        expect(state).toMatchObject({ available: true, timesUsed: 2 });
        expect('unavailable' in state).toBe(false);
    });

    it('ends with the first success for an opportunity that repeats until it succeeds', () => {
        expect(of('listen', [use('listen', 'failure'), use('listen', 'criticalFailure')]).available).toBe(true);
        expect(of('listen', [use('listen', 'failure'), use('listen', 'criticalSuccess')])).toMatchObject({
            available: false,
            unavailable: 'succeeded',
        });
    });

    it('comes once after each fight for an opportunity that is once per fight', () => {
        expect(of('hide', [])).toMatchObject({ available: false, unavailable: 'noFight' });
        expect(of('hide', [apReason('noise')]).available).toBe(false);
        expect(of('hide', [apReason('fight')])).toMatchObject({ available: true, fightSinceLastUse: true });
        expect(of('hide', [apReason('fight'), use('hide', 'failure')])).toMatchObject({
            available: false,
            unavailable: 'noFight',
            fightSinceLastUse: false,
        });
        expect(of('hide', [apReason('fight'), use('hide', 'failure'), apReason('fight')]).available).toBe(true);
    });

    it('waits for its requirement', () => {
        expect(of('gasp', []).available).toBe(true);
        const held = of('gasp', [edgePointGrant({ name: 'Pass', playerText: '', gmTruth: '', kind: 'good' })]);
        expect(held).toMatchObject({ available: false, unavailable: 'requirements' });
    });

    it('says that it is used up rather than that its requirement fails, when both are so', () => {
        const blocked = {
            ...design,
            opportunities: [
                {
                    ...design.opportunities[0],
                    requirements: { condition: { kind: 'flag' as const, flag: 'key', value: false } },
                },
            ],
        };
        expect(play(blocked, [use('keys', 'success')]).opportunities.keys.unavailable).toBe('used');
    });
});
