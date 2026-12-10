import { describe, expect, it } from 'vitest';
import { complicationDismissedEvent } from '../../../src/rules/events';
import { reduce } from '../../../src/rules/reducer';
import { design as designOf, optionInput, twoOptions } from '../helpers';
import {
    type Step,
    adjustAp,
    adjustIp,
    apReason,
    complicationDismissed,
    complicationGroupResolved,
    complicationPc,
    complicationResolved,
    complicationTriggered,
    endRound,
    flagChange,
    logOf,
    partyOf,
    play,
    result,
    undo,
} from './helpers';

const bands = [
    { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
    { id: 'uneasy', name: 'Uneasy', thresholds: [{ id: 'uneasy-1', from: 3 }] },
    { id: 'roused', name: 'Roused', thresholds: [{ id: 'roused-1', from: 6, dcIncrease: 2 }] },
];
const ap = (amount: number) => ({ kind: 'ap' as const, amount });
const costly = { failure: { effects: [ap(1)] }, criticalFailure: { effects: [ap(2)] } };
const checked = { options: twoOptions(), results: costly };
const groupRules = [
    { successes: 'moreThanHalf', degree: 'success' },
    { successes: 'exactlyHalf', degree: 'failure' },
    { successes: 'fewerThanHalf', degree: 'failure' },
    { successes: 'none', degree: 'criticalFailure' },
] as const;

const design = {
    flags: [{ id: 'lit', label: 'Lit' }],
    awareness: {
        failAt: 30,
        bands,
        reasons: [
            {
                id: 'spook',
                label: 'Spook',
                effects: [{ kind: 'triggerComplication' as const, complication: 'porter' }],
            },
        ],
    },
    obstacles: [
        {
            id: 'door',
            name: 'Door',
            scope: 'group' as const,
            ip: 9,
            options: [optionInput('pick'), optionInput('force')],
        },
    ],
    complications: [
        {
            id: 'porter',
            name: 'Porter',
            ...checked,
            triggers: [{ kind: 'thresholdFirstReached' as const, threshold: 'uneasy-1' }],
        },
        {
            id: 'lamps',
            name: 'Lamps',
            automaticResult: { effects: [{ kind: 'setFlag' as const, flag: 'lit' }] },
            triggers: [{ kind: 'thresholdEveryTime' as const, threshold: 'uneasy-1' }],
            blocks: 'none' as const,
        },
        {
            id: 'count',
            name: 'Count',
            ...checked,
            triggers: [{ kind: 'thresholdFirstReached' as const, threshold: 'roused-1' }],
            rollers: { kind: 'groupScored' as const, rules: [...groupRules] },
            blocks: 'everyPc' as const,
        },
        {
            id: 'patrol',
            name: 'Patrol',
            ...checked,
            triggers: [{ kind: 'round' as const, round: 3 }],
            onlyIf: { kind: 'not' as const, condition: { kind: 'flag' as const, flag: 'lit' } },
            rollers: { kind: 'everyPc' as const },
        },
        {
            id: 'snapped',
            name: 'Snapped',
            ...checked,
            ip: 2,
            triggers: [{ kind: 'criticalFailure' as const, obstacle: 'door', option: 'pick' }],
        },
        {
            id: 'noise',
            name: 'Noise',
            automaticResult: { effects: [ap(1), { kind: 'triggerComplication' as const, complication: 'noise' }] },
            triggers: [{ kind: 'criticalFailure' as const, obstacle: 'door' }],
        },
    ],
};
const party = partyOf(4);
const idle = { active: false, timesTriggered: 0, timesResolved: 0, blocked: [], resolvedPcs: [], usableEdgePoints: [] };
const to = (total: number) => adjustAp('visible', total);
const attention = (steps: Step[], parts: Parameters<typeof play>[0] = design) =>
    play(parts, steps).attention.map((item) => item.kind === 'complication' && item.complication);

describe('a complication before it is triggered', () => {
    it('is idle, blocks nobody and resolves its options', () => {
        const state = play(design, []);
        expect(state.complications.porter).toEqual({
            ...idle,
            options: {
                first: { dc: { beforeIncrease: 20, value: 20 }, difficulty: 'none', closed: false },
                second: { dc: { beforeIncrease: 20, value: 20 }, difficulty: 'none', closed: false },
            },
        });
        expect(state.complications.snapped).toMatchObject({ ...idle, ip: 0, need: 2 });
        expect(state.attention).toEqual([]);
    });
});

describe('triggers', () => {
    it('triggers the first time its threshold is reached, as part of the event that reached it', () => {
        expect(attention([to(2)])).toEqual([]);
        const state = play(design, [to(3)]);
        expect(state.complications.porter).toMatchObject({ active: true, timesTriggered: 1 });
        expect(state.attention).toEqual([
            { kind: 'complication', complication: 'porter' },
            { kind: 'complication', complication: 'lamps' },
        ]);
        expect(state.log[0].changes).toEqual([
            { kind: 'ap', pool: 'visible', amount: 3 },
            { kind: 'thresholdReached', threshold: 'uneasy-1' },
            { kind: 'complicationTriggered', complication: 'porter' },
            { kind: 'complicationTriggered', complication: 'lamps' },
        ]);
    });

    it('triggers a first-time complication once per run, and an every-time one at each new crossing', () => {
        const steps = [
            to(3),
            complicationResolved({ complication: 'porter', degree: 'success' }),
            complicationResolved({ complication: 'lamps' }),
            to(-3),
            to(3),
        ];
        const state = play(design, steps);
        expect(state.complications.porter).toMatchObject({ active: false, timesTriggered: 1, timesResolved: 1 });
        expect(state.complications.lamps).toMatchObject({ active: true, timesTriggered: 2, timesResolved: 1 });
    });

    it('does not trigger an every-time complication again while the total stays at or above the threshold', () => {
        const state = play(design, [to(3), complicationResolved({ complication: 'lamps' }), to(1), to(-1)]);
        expect(state.complications.lamps).toMatchObject({ active: false, timesTriggered: 1 });
    });

    it('does not trigger again what is already waiting for the GM', () => {
        const state = play(design, [to(3), to(-3), to(3), apReason('spook')]);
        expect(state.complications.lamps.timesTriggered).toBe(1);
        expect(state.complications.porter.timesTriggered).toBe(1);
        expect(state.log[3].changes).toEqual([]);
    });

    it('removes the trigger when the crossing is undone, and triggers as the first time at a later crossing', () => {
        const log = logOf(to(3), to(-3), to(4));
        const undone = reduce(designOf(design), party, undo(log, 'e1'));
        expect(undone.log[0].changes).toEqual([]);
        expect(undone.log[2].changes).toContainEqual({ kind: 'complicationTriggered', complication: 'porter' });
        expect(undone.complications.porter.timesTriggered).toBe(1);
        expect(reduce(designOf(design), party, undo(log, 'e1', 'e3')).attention).toEqual([]);
    });

    it('triggers on a critical failure on the obstacle, for the PC who failed', () => {
        expect(attention([result('door', 'failure', { pc: 'pc2' })])).toEqual([]);
        const state = play(design, [result('door', 'criticalFailure', { pc: 'pc2', option: 'force' })]);
        expect(state.attention).toEqual([{ kind: 'complication', complication: 'noise' }]);
        expect(state.complications.noise).toMatchObject({ active: true, pc: 'pc2', blocked: ['pc2'] });
    });

    it('triggers on a critical failure on a named option only when the result named it', () => {
        expect(attention([result('door', 'criticalFailure')])).toEqual(['noise']);
        expect(attention([result('door', 'criticalFailure', { option: 'pick' })])).toEqual(['snapped', 'noise']);
    });

    it('triggers when its round begins', () => {
        expect(attention([endRound()], { ...design, clock: { enabled: false } })).toEqual([]);
        const state = play({ ...design, clock: { enabled: false } }, [endRound(), endRound()]);
        expect(state.attention).toEqual([{ kind: 'complication', complication: 'patrol' }]);
        expect(state.log[1].changes).toEqual([
            { kind: 'round', round: 3 },
            { kind: 'complicationTriggered', complication: 'patrol' },
        ]);
    });

    it('does not trigger while its condition does not hold, and that uses the occasion up', () => {
        const quiet = { ...design, clock: { enabled: false } };
        const state = play(quiet, [
            flagChange('lit', true),
            endRound(),
            endRound(),
            flagChange('lit', false),
            endRound(),
        ]);
        expect(state.complications.patrol.timesTriggered).toBe(0);
    });

    it('triggers by the hand of the GM, who may say which PC it falls on', () => {
        const state = play(design, [complicationTriggered('porter', 'pc3')]);
        expect(state.complications.porter).toMatchObject({ active: true, pc: 'pc3', blocked: ['pc3'] });
        expect(state.log[0].changes).toEqual([{ kind: 'complicationTriggered', complication: 'porter', pc: 'pc3' }]);
    });

    it('lets the GM name the PC a waiting complication falls on, and name another', () => {
        const state = play(design, [to(3), complicationPc('porter', 'pc1')]);
        expect(state.complications.porter).toMatchObject({ timesTriggered: 1, pc: 'pc1', blocked: ['pc1'] });
        expect(state.log[1].changes).toEqual([{ kind: 'complicationPc', complication: 'porter', pc: 'pc1' }]);
        const moved = play(design, [to(3), complicationPc('porter', 'pc1'), complicationPc('porter', 'pc4')]);
        expect(moved.complications.porter).toMatchObject({ pc: 'pc4', blocked: ['pc4'] });
    });

    it('names no PC for a complication that is not waiting, and records nothing', () => {
        const state = play(design, [complicationPc('porter', 'pc1')]);
        expect(state.complications.porter).toMatchObject({ active: false, timesTriggered: 0 });
        expect(state.attention).toEqual([]);
        expect(state.log[0].changes).toEqual([]);
    });

    it('does not turn the naming of a PC into a trigger when the crossing that triggered it is undone', () => {
        const log = logOf(to(3), complicationPc('porter', 'pc1'));
        const undone = reduce(designOf(design), party, undo(log, 'e1'));
        expect(undone.complications.porter).toMatchObject({ active: false, timesTriggered: 0, blocked: [] });
        expect(undone.attention).toEqual([]);
    });

    it('leaves a waiting complication as it is when the GM triggers it again, even for another PC', () => {
        const state = play(design, [complicationTriggered('porter', 'pc3'), complicationTriggered('porter', 'pc1')]);
        expect(state.complications.porter).toMatchObject({ timesTriggered: 1, pc: 'pc3' });
        expect(state.log[1].changes).toEqual([]);
    });

    it('leaves a waiting complication with the PC it fell on when another PC sets off its trigger', () => {
        const fail = (pc: string) => result('door', 'criticalFailure', { pc });
        const state = play(design, [fail('pc2'), fail('pc3')]);
        expect(state.complications.noise).toMatchObject({ timesTriggered: 1, pc: 'pc2', blocked: ['pc2'] });
        expect(state.log[1].changes).not.toContainEqual(expect.objectContaining({ complication: 'noise' }));
    });

    it('triggers by an effect', () => {
        expect(attention([apReason('spook')])).toEqual(['porter']);
    });

    it('falls on the PC of the result whose effect triggered it', () => {
        const trips = {
            criticalFailure: { effects: [{ kind: 'triggerComplication' as const, complication: 'porter' }] },
        };
        const trapped = {
            ...design,
            obstacles: [{ ...design.obstacles[0], results: trips }],
            complications: [design.complications[0]],
        };
        const state = play(trapped, [result('door', 'criticalFailure', { pc: 'pc3' })]);
        expect(state.complications.porter).toMatchObject({ active: true, pc: 'pc3', blocked: ['pc3'] });
        expect(state.log[0].changes).toContainEqual({
            kind: 'complicationTriggered',
            complication: 'porter',
            pc: 'pc3',
        });
    });

    it('triggers at once what a run already meets when it opens, and notes it in the opening', () => {
        const early = {
            id: 'early',
            name: 'Early',
            automaticResult: {},
            triggers: [{ kind: 'round' as const, round: 1 }],
        };
        const state = play({ complications: [early] }, []);
        expect(state.attention).toEqual([{ kind: 'complication', complication: 'early' }]);
        expect(state.opening).toEqual([{ kind: 'complicationTriggered', complication: 'early' }]);
    });
});

describe('dismissing and resolving', () => {
    it('dismisses a complication without applying anything', () => {
        const state = play(design, [to(3), complicationDismissed('porter', 'e1')]);
        expect(state.complications.porter).toMatchObject({ active: false, timesTriggered: 1, timesResolved: 0 });
        expect(state.attention).toEqual([{ kind: 'complication', complication: 'lamps' }]);
        expect(state.log[1].changes).toEqual([{ kind: 'complicationDismissed', complication: 'porter' }]);
        expect(play(design, [complicationDismissed('porter', 'e1')]).log[0].changes).toEqual([]);
    });

    it('does nothing when the trigger it dismissed is undone, and never clears a trigger that comes after it', () => {
        const log = logOf(
            complicationTriggered('porter'),
            complicationDismissed('porter', 'e1'),
            complicationTriggered('porter'),
        );
        const replayed = (of: typeof log) => reduce(designOf(design), partyOf(), of);
        expect(replayed(log).complications.porter).toMatchObject({ active: true, timesTriggered: 2 });
        const undone = replayed(undo(log, 'e1'));
        expect(undone.log[1].changes).toEqual([]);
        expect(undone.complications.porter).toMatchObject({ active: true, timesTriggered: 1 });
    });

    it('says which event triggered a waiting complication, and a dismissal that names it clears only that one', () => {
        const waiting = play(design, [complicationTriggered('porter')]);
        expect(waiting.complications.porter).toMatchObject({ active: true, triggeredBy: 'e1' });
        // The first trigger is dismissed by name. With it undone, the second trigger is another one, and stays.
        const log = logOf(
            complicationTriggered('porter'),
            complicationTriggered('porter'),
            complicationDismissed('porter', 'e1'),
        );
        const replayed = (of: typeof log) => reduce(designOf(design), partyOf(), of);
        expect(replayed(log).complications.porter.active).toBe(false);
        const undone = replayed(undo(log, 'e1'));
        expect(undone.complications.porter).toMatchObject({ active: true, triggeredBy: 'e2' });
        expect(undone.log[2].changes).toEqual([]);
    });

    it('dismisses a complication that was triggered as the run opened by naming no event', () => {
        const atOnce = { kind: 'thresholdFirstReached' as const, threshold: 'calm-0' };
        const opens = {
            awareness: { failAt: 9, bands: [{ id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] }] },
            complications: [
                { id: 'early', name: 'Early', automaticResult: {}, triggers: [atOnce] },
                { id: 'late', name: 'Late', automaticResult: {} },
            ],
        };
        expect(play(opens, []).complications.early).toMatchObject({ active: true, triggeredBy: null });
        expect(play(opens, [complicationDismissed('early', null)]).complications.early.active).toBe(false);
        expect(play(opens, [complicationDismissed('early', 'e9')]).complications.early.active).toBe(true);
        const byHand = [complicationTriggered('late'), complicationDismissed('late', null)];
        expect(play(opens, byHand).complications.late.active).toBe(true);
    });

    it('tells a dismissal of a complication triggered at the opening from one of a complication not waiting', () => {
        const atOnce = { kind: 'thresholdFirstReached' as const, threshold: 'calm-0' };
        const opens = designOf({
            awareness: { failAt: 9, bands: [{ id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] }] },
            complications: [
                { id: 'early', name: 'Early', automaticResult: {}, triggers: [atOnce] },
                { id: 'late', name: 'Late', automaticResult: {} },
            ],
        });
        const stamp = { id: 'e1', seq: 1, time: 1, user: 'gm' };
        const { early, late } = reduce(opens, partyOf(), {}).complications;
        expect(early).toMatchObject({ active: true, triggeredBy: null });
        expect(late.active).toBe(false);
        if (!early.active) expect.fail('the complication is not waiting');
        const real = complicationDismissedEvent(stamp, 'early', early);
        expect(real).toMatchObject({ was: 'waiting', triggeredBy: null });
        expect(reduce(opens, partyOf(), { e1: real }).complications.early.active).toBe(false);
        // Built from the entry of one that is not waiting, which the types refuse, it names no trigger either. It
        // must not pass for a dismissal of the one that waits since the opening.
        // @ts-expect-error a dismissal takes a complication that is waiting
        const idle = complicationDismissedEvent(stamp, 'early', late);
        expect(idle).toMatchObject({ was: 'idle', triggeredBy: null });
        expect(reduce(opens, partyOf(), { e1: idle }).complications.early.active).toBe(true);
    });

    it('resolves with a degree and applies the effects of that result in the same entry', () => {
        const state = play(design, [
            to(3),
            complicationResolved({ complication: 'porter', degree: 'criticalFailure' }),
        ]);
        expect(state.complications.porter).toMatchObject({ active: false, timesResolved: 1, blocked: [] });
        expect(state.ap.total).toBe(5);
        expect(state.log[1].changes).toEqual([
            { kind: 'complicationResolved', complication: 'porter' },
            { kind: 'ap', pool: 'visible', amount: 2 },
        ]);
    });

    it('applies nothing beyond the authored result: a complication without IP has no core result', () => {
        const state = play(design, [to(3), complicationResolved({ complication: 'porter', degree: 'success' })]);
        expect(state.ap.total).toBe(3);
        expect(state.log[1].changes).toEqual([{ kind: 'complicationResolved', complication: 'porter' }]);
    });

    it('applies the one automatic result of a complication with no check when the GM resolves it, not before', () => {
        expect(play(design, [to(3)]).flags.lit).toBe(false);
        const state = play(design, [to(3), complicationResolved({ complication: 'lamps' })]);
        expect(state.flags.lit).toBe(true);
        expect(state.complications.lamps.active).toBe(false);
    });

    it('marks it resolved before its effects apply, so that a result can trigger the same complication again', () => {
        const state = play(design, [
            result('door', 'criticalFailure'),
            complicationResolved({ complication: 'noise' }),
        ]);
        expect(state.complications.noise).toMatchObject({ active: true, timesTriggered: 2, timesResolved: 1 });
    });

    it('applies the effects of a named option on a success and remembers the success on it', () => {
        const loud = {
            ...design,
            complications: [
                {
                    id: 'porter',
                    name: 'Porter',
                    options: [
                        optionInput('bribe', { onSuccess: [ap(1)] }),
                        optionInput('charm', {
                            closedWhen: { kind: 'successOnOption', element: 'porter', option: 'bribe' },
                        }),
                    ],
                },
            ],
        };
        const resolved = complicationResolved({ complication: 'porter', degree: 'success', option: 'bribe' });
        const state = play(loud, [complicationTriggered('porter'), resolved]);
        expect(state.ap.total).toBe(1);
        expect(state.complications.porter.options.charm.closed).toBe(true);
    });

    it('applies a resolution the GM gives to a complication that was never triggered', () => {
        const state = play(design, [complicationResolved({ complication: 'porter', degree: 'failure' })]);
        expect(state.ap.total).toBe(1);
        expect(state.complications.porter).toMatchObject({ active: false, timesTriggered: 0, timesResolved: 1 });
    });

    it('lists the events of a complication the design no longer has as orphans', () => {
        const without = { ...design, complications: [] };
        const steps = [
            complicationTriggered('porter'),
            complicationResolved({ complication: 'porter' }),
            complicationDismissed('porter', 'e1'),
            complicationGroupResolved({ complication: 'porter', successes: 1, rollers: 4 }),
        ];
        const state = play(without, [...steps, apReason('spook')]);
        expect(state.orphans).toHaveLength(4);
        expect(state.orphans[0].missing).toEqual({ expected: ['complication'], id: 'porter' });
        expect(state.complications).toEqual({});
        expect(state.log[4].changes).toEqual([]);
    });
});

describe('who rolls and who is blocked', () => {
    it('blocks nobody for a one-PC complication until a PC is known', () => {
        expect(play(design, [to(3)]).complications.porter.blocked).toEqual([]);
    });

    it('blocks nobody when the design says the complication blocks none', () => {
        expect(play(design, [complicationTriggered('lamps', 'pc1')]).complications.lamps.blocked).toEqual([]);
    });

    it('keeps an every-PC complication waiting until each PC has a result, blocking those still to roll', () => {
        const fail = (pc: string) => complicationResolved({ complication: 'patrol', degree: 'failure', pc });
        const two = play(design, [complicationTriggered('patrol'), fail('pc1'), fail('pc3')], party);
        expect(two.complications.patrol).toMatchObject({
            active: true,
            resolvedPcs: ['pc1', 'pc3'],
            blocked: ['pc2', 'pc4'],
            timesResolved: 0,
        });
        expect(two.ap.total).toBe(2);
        expect(two.log[1].changes).toEqual([{ kind: 'ap', pool: 'visible', amount: 1 }]);

        const all = play(
            design,
            [complicationTriggered('patrol'), fail('pc1'), fail('pc3'), fail('pc2'), fail('pc4')],
            party,
        );
        expect(all.complications.patrol).toMatchObject({
            active: false,
            timesResolved: 1,
            blocked: [],
            resolvedPcs: [],
        });
        expect(all.log[4].changes[0]).toEqual({ kind: 'complicationResolved', complication: 'patrol' });
    });

    it('applies nothing when a PC who has already faced it gets another result', () => {
        const fail = complicationResolved({ complication: 'patrol', degree: 'failure', pc: 'pc1' });
        const state = play(design, [complicationTriggered('patrol'), fail, fail], party);
        expect(state.ap.total).toBe(1);
        expect(state.log[2].changes).toEqual([]);
        expect(state.complications.patrol).toMatchObject({ active: true, resolvedPcs: ['pc1'] });
    });

    it('resolves an every-PC complication for everyone when the result names no PC', () => {
        const state = play(design, [
            complicationTriggered('patrol'),
            complicationResolved({ complication: 'patrol', degree: 'success' }),
        ]);
        expect(state.complications.patrol.active).toBe(false);
    });

    it('blocks every PC when the design says so, until it is resolved', () => {
        const state = play(design, [to(6)]);
        expect(state.complications.count.blocked).toEqual(['pc1', 'pc2', 'pc3', 'pc4']);
    });
});

describe('group scoring', () => {
    const scored = (successes: number, rollers = 4) =>
        play(design, [to(6), complicationGroupResolved({ complication: 'count', successes, rollers })]);

    it.each([
        [3, 0],
        [2, 1],
        [1, 1],
        [0, 2],
    ])('judges the party as one: %i of 4 successes costs %i AP', (successes, cost) => {
        const state = scored(successes);
        expect(state.ap.total).toBe(6 + cost);
        expect(state.complications.count).toMatchObject({ active: false, timesResolved: 1 });
    });

    it('counts against the rollers the event names, whatever the party is now', () => {
        expect(scored(2, 3).ap.total).toBe(6);
        expect(scored(2, 5).ap.total).toBe(7);
    });

    it('resolves without a result when the design gives no rule for the share', () => {
        const partial = {
            ...design,
            complications: [
                { ...design.complications[2], rollers: { kind: 'groupScored' as const, rules: [groupRules[0]] } },
            ],
        };
        const state = play(partial, [
            complicationTriggered('count'),
            complicationGroupResolved({ complication: 'count', successes: 0, rollers: 4 }),
        ]);
        expect(state.complications.count.active).toBe(false);
        expect(state.log[1].changes).toEqual([{ kind: 'complicationResolved', complication: 'count' }]);
    });
});

describe('a complication with IP', () => {
    const snap = result('door', 'criticalFailure', { option: 'pick', pc: 'pc1' });
    const quiet = { ...design, complications: [design.complications[4]] };

    it('earns IP and AP by the core rule from results on it, and resolves when its IP is met', () => {
        const working = play(quiet, [snap, result('snapped', 'success'), result('snapped', 'failure')]);
        expect(working.complications.snapped).toMatchObject({ active: true, ip: 1, need: 2 });
        expect(working.ap.total).toBe(2 + 1 + 1);
        expect(working.log[1].changes).toEqual([{ kind: 'complicationIp', complication: 'snapped', amount: 1 }]);
        expect(working.log[2].changes).toEqual([
            { kind: 'ap', pool: 'visible', amount: 1 },
            { kind: 'ap', pool: 'visible', amount: 1 },
            { kind: 'thresholdReached', threshold: 'uneasy-1' },
        ]);

        const done = play(quiet, [snap, result('snapped', 'criticalSuccess')]);
        expect(done.complications.snapped).toMatchObject({ active: false, timesResolved: 1, ip: 0 });
        expect(done.log[1].changes).toEqual([
            { kind: 'complicationIp', complication: 'snapped', amount: 2 },
            { kind: 'complicationResolved', complication: 'snapped' },
        ]);
    });

    it('starts from no IP each time it is triggered', () => {
        const state = play(quiet, [snap, result('snapped', 'success'), complicationDismissed('snapped', 'e1'), snap]);
        expect(state.complications.snapped).toMatchObject({ active: true, ip: 0, timesTriggered: 2 });
    });

    it('earns no IP while it is not triggered, though a failure still alerts the house', () => {
        const state = play(quiet, [result('snapped', 'success'), result('snapped', 'failure')]);
        expect(state.complications.snapped).toMatchObject({ ip: 0, timesResolved: 0 });
        expect(state.log[0].changes).toEqual([]);
        expect(state.ap.total).toBe(2);
    });

    it('lets the GM change its IP by hand, between 0 and what it needs, and resolves it when the need is met', () => {
        const up = play(quiet, [snap, adjustIp({ obstacle: 'snapped', amount: 1 })]);
        expect(up.complications.snapped).toMatchObject({ active: true, ip: 1 });
        expect(up.log[1].changes).toEqual([{ kind: 'complicationIp', complication: 'snapped', amount: 1 }]);

        const down = play(quiet, [
            snap,
            adjustIp({ obstacle: 'snapped', amount: 1 }),
            adjustIp({ obstacle: 'snapped', amount: -5 }),
        ]);
        expect(down.complications.snapped.ip).toBe(0);
        expect(down.log[2].changes).toEqual([{ kind: 'complicationIp', complication: 'snapped', amount: -1 }]);

        const met = play(quiet, [snap, adjustIp({ obstacle: 'snapped', amount: 9 })]);
        expect(met.complications.snapped).toMatchObject({ active: false, timesResolved: 1 });
        expect(met.log[1].changes).toEqual([
            { kind: 'complicationIp', complication: 'snapped', amount: 2 },
            { kind: 'complicationResolved', complication: 'snapped' },
        ]);
    });

    it('has no IP to change by hand while it is not waiting, or when it has no IP at all', () => {
        expect(play(quiet, [adjustIp({ obstacle: 'snapped', amount: 1 })]).log[0].changes).toEqual([]);
        expect(play(design, [to(3), adjustIp({ obstacle: 'porter', amount: 1 })]).log[1].changes).toEqual([]);
    });

    it('ignores a result on a complication that has no IP, which is resolved, not worked on', () => {
        const state = play(design, [to(3), result('porter', 'criticalFailure')]);
        expect(state.ap.total).toBe(3);
        expect(state.log[1].changes).toEqual([]);
        expect(state.complications.porter.active).toBe(true);
    });
});

describe('the DC increase on complication options', () => {
    const dcOf = (appliesTo: 'obstacles' | 'obstaclesAndComplications') =>
        play({ ...design, awareness: { ...design.awareness, dcIncreaseAppliesTo: appliesTo } }, [to(6)]).complications
            .porter.options.first.dc;

    // A level 5 party has a level-based DC of 20 (GM Core pg. 53, https://2e.aonprd.com/Rules.aspx?ID=2627).
    it('leaves complication DCs alone when the design raises obstacle DCs only', () => {
        expect(dcOf('obstacles')).toEqual({ beforeIncrease: 20, value: 20 });
    });

    it('raises complication DCs too when the design says so', () => {
        expect(dcOf('obstaclesAndComplications')).toEqual({ beforeIncrease: 20, value: 22 });
    });
});

describe('first-time complications on the Awareness track', () => {
    it('names on each threshold and each band the complications that trigger there the first time', () => {
        const { track, bands: shown } = play(design, [to(4)]).awareness;
        expect(track.map(({ id, firstTime }) => [id, firstTime])).toEqual([
            ['calm-0', []],
            ['uneasy-1', ['porter']],
            ['roused-1', ['count']],
        ]);
        expect(shown).toEqual([
            { id: 'calm', from: 0, reached: true, current: false, firstTime: [] },
            { id: 'uneasy', from: 3, reached: true, current: true, firstTime: ['porter'] },
            { id: 'roused', from: 6, reached: false, current: false, firstTime: ['count'] },
        ]);
    });
});
