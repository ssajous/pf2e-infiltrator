import { describe, expect, it } from 'vitest';
import { optionInput, twoOptions } from '../helpers';
import { adjustAp, apReason, clockPause, endRound, flagChange, jump, play, result, start } from './helpers';

// The spec's example: Calm from 0, Uneasy at 6 and 9 (+1 DC), Roused at 12 and 15 (+2 DC).
const bands = [
    { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
    {
        id: 'uneasy',
        name: 'Uneasy',
        thresholds: [
            { id: 'uneasy-1', from: 6 },
            { id: 'uneasy-2', from: 9, dcIncrease: 1 },
        ],
    },
    {
        id: 'roused',
        name: 'Roused',
        thresholds: [
            { id: 'roused-1', from: 12 },
            { id: 'roused-2', from: 15, dcIncrease: 2 },
        ],
    },
];
const awareness = (extra: object = {}) => ({ failAt: 20, bands, ...extra });
const gate = (extra: object = {}) => ({
    id: 'gate',
    name: 'Gate',
    scope: 'group' as const,
    ip: 5,
    options: twoOptions(),
    ...extra,
});
const reason = (id: string, effects: object[], fight = false) => ({ id, label: id, effects: effects as never, fight });
const ap = (amount: number, pool?: 'hidden') => ({ kind: 'ap', amount, ...(pool && { pool }) });
const to = (total: number) => adjustAp('visible', total);

describe('Awareness Point pools, thresholds and bands', () => {
    it('starts in the first band with nothing reached beyond it', () => {
        expect(play({ awareness: awareness() }, []).awareness).toEqual({
            track: [
                { id: 'calm-0', band: 'calm', from: 0, dcIncrease: 0, reached: true, current: true },
                { id: 'uneasy-1', band: 'uneasy', from: 6, dcIncrease: 0, reached: false, current: false },
                { id: 'uneasy-2', band: 'uneasy', from: 9, dcIncrease: 1, reached: false, current: false },
                { id: 'roused-1', band: 'roused', from: 12, dcIncrease: 1, reached: false, current: false },
                { id: 'roused-2', band: 'roused', from: 15, dcIncrease: 2, reached: false, current: false },
            ],
            threshold: 'calm-0',
            band: 'calm',
            highestBand: 'calm',
            dcIncrease: 0,
            failAt: 20,
            jump: { target: { band: 'uneasy', ap: 6 }, needsConfirmation: false },
        });
    });

    it('drives the threshold, the band and the DC increase by the total of both pools', () => {
        const state = play({ awareness: awareness() }, [adjustAp('visible', 4), adjustAp('hidden', 5)]);
        expect(state.ap).toMatchObject({ visible: 4, hidden: 5, total: 9 });
        expect(state.awareness).toMatchObject({ threshold: 'uneasy-2', band: 'uneasy', dcIncrease: 1 });
        expect(state.awareness.track.map((step) => step.current)).toEqual([false, false, true, false, false]);
    });

    it('carries a DC increase into the next band until a new one is given', () => {
        expect(play({ awareness: awareness() }, [to(12)]).awareness).toMatchObject({ band: 'roused', dcIncrease: 1 });
        expect(play({ awareness: awareness() }, [to(15)]).awareness.dcIncrease).toBe(2);
    });

    it('adds the DC increase in force to the DC of every obstacle option, but not to its difficulty', () => {
        const design = {
            awareness: awareness(),
            obstacles: [gate({ options: [optionInput('sneak'), optionInput('talk')] })],
        };
        // A level 5 party has a level-based DC of 20 (GM Core pg. 53, https://2e.aonprd.com/Rules.aspx?ID=2627).
        expect(play(design, [to(15)]).obstacles.gate.options.sneak).toEqual({
            dc: { beforeIncrease: 20, value: 22 },
            difficulty: 'none',
            closed: false,
        });
    });

    it('says which thresholds were reached for the first time, once each', () => {
        const state = play({ awareness: awareness() }, [to(9), to(-9), to(10)]);
        expect(state.log.map((entry) => entry.changes)).toEqual([
            [
                { kind: 'ap', pool: 'visible', amount: 9 },
                { kind: 'thresholdReached', threshold: 'uneasy-1' },
                { kind: 'thresholdReached', threshold: 'uneasy-2' },
            ],
            [{ kind: 'ap', pool: 'visible', amount: -9 }],
            [{ kind: 'ap', pool: 'visible', amount: 10 }],
        ]);
    });

    it('remembers the highest band reached after the total drops', () => {
        const state = play({ awareness: awareness() }, [to(13), to(-10)]);
        expect(state.awareness).toMatchObject({ band: 'calm', highestBand: 'roused', threshold: 'calm-0' });
        expect(state.awareness.track.map((step) => step.reached)).toEqual([true, true, true, true, false]);
    });

    it('has no band while the total is below a first threshold that starts above 0', () => {
        const late = {
            failAt: 9,
            bands: [{ id: 'uneasy', name: 'Uneasy', thresholds: [{ id: 'uneasy-1', from: 3 }] }],
        };
        const state = play({ awareness: late }, []);
        expect(state.awareness).toEqual({
            track: [{ id: 'uneasy-1', band: 'uneasy', from: 3, dcIncrease: 0, reached: false, current: false }],
            dcIncrease: 0,
            failAt: 9,
            jump: { target: { band: 'uneasy', ap: 3 }, needsConfirmation: false },
        });
    });

    it('lets the GM take a pool down to 0 but not below', () => {
        const state = play({ awareness: awareness() }, [adjustAp('hidden', 2), adjustAp('hidden', -5)]);
        expect(state.ap.hidden).toBe(0);
        expect(state.log[1].changes).toEqual([{ kind: 'ap', pool: 'hidden', amount: -2 }]);
    });
});

describe('effects on Awareness Points and the floor', () => {
    const design = (floor: 'none' | 'highestBandReached', extra: object = {}) => ({
        awareness: awareness({
            floor,
            reasons: [
                reason('calm-down', [ap(-4)]),
                reason('noise', [ap(2)]),
                reason('whisper', [ap(3, 'hidden')]),
                reason('hush', [ap(-2, 'hidden')]),
            ],
        }),
        ...extra,
    });

    it('adds to the pool an effect names, the visible one by default', () => {
        const state = play(design('none'), [apReason('noise'), apReason('whisper')]);
        expect(state.ap).toMatchObject({ visible: 2, hidden: 3, total: 5 });
        expect(state.log[1].changes).toEqual([{ kind: 'ap', pool: 'hidden', amount: 3 }]);
    });

    it('reduces freely without a floor, stopping only when the pool is empty', () => {
        const state = play(design('none'), [
            to(10),
            apReason('calm-down'),
            apReason('calm-down'),
            apReason('calm-down'),
        ]);
        expect(state.ap).toMatchObject({ visible: 0, floor: 0 });
        expect(state.log[3].changes).toEqual([{ kind: 'ap', pool: 'visible', amount: -2 }]);
    });

    it('never reduces below the start of the highest band reached when the floor is on', () => {
        const state = play(design('highestBandReached'), [to(10), apReason('calm-down'), apReason('calm-down')]);
        expect(state.ap).toMatchObject({ visible: 6, total: 6, floor: 6 });
        expect(state.log.slice(1).map((entry) => entry.changes)).toEqual([
            [{ kind: 'ap', pool: 'visible', amount: -4 }],
            [],
        ]);
    });

    it('holds the floor against a reduction of the hidden pool too, since the floor is on the total', () => {
        const state = play(design('highestBandReached'), [to(5), adjustAp('hidden', 2), apReason('hush')]);
        expect(state.ap).toMatchObject({ hidden: 1, total: 6, floor: 6 });
    });

    it('never blocks the GM, and an effect does not push a total back up to the floor', () => {
        const state = play(design('highestBandReached'), [to(10), to(-8), apReason('calm-down')]);
        expect(state.ap).toMatchObject({ visible: 2, total: 2, floor: 6 });
        expect(state.log[2].changes).toEqual([]);
    });

    it('combines the band floor with the minimum of the start option, whichever is higher', () => {
        const options = { startOptions: [{ id: 'edgy', label: 'Edgy', ap: 8, minimumAp: 7 }] };
        const bandFloorOff = play(design('none', options), [start('edgy'), apReason('calm-down')]);
        expect(bandFloorOff.ap).toMatchObject({ total: 7, floor: 7 });
        const higherBand = play(design('highestBandReached', options), [start('edgy'), to(5), apReason('calm-down')]);
        expect(higherBand.ap).toMatchObject({ total: 12, floor: 12 });
    });
});

describe('jumps', () => {
    const design = (jumpRule: object = {}) => ({
        awareness: awareness({
            jump: jumpRule,
            reasons: [
                reason('alarm', [{ kind: 'jumpToBand', band: 'roused' }]),
                reason('stir', [{ kind: 'jumpToNextBand' }]),
            ],
        }),
    });

    it('adds the visible AP that reaches the start of the next band, as in the spec: from 7 to 12', () => {
        const state = play(design(), [to(7), jump()]);
        expect(state.ap).toMatchObject({ visible: 12, total: 12 });
        expect(state.awareness).toMatchObject({ band: 'roused', jump: {} });
        expect(state.log[1].changes).toEqual([
            { kind: 'ap', pool: 'visible', amount: 5 },
            { kind: 'thresholdReached', threshold: 'uneasy-2' },
            { kind: 'thresholdReached', threshold: 'roused-1' },
        ]);
    });

    it('names the band the next jump goes to and what it adds, counting hidden points', () => {
        expect(play(design(), [to(2), adjustAp('hidden', 1)]).awareness.jump.target).toEqual({ band: 'uneasy', ap: 3 });
    });

    it('has no target in the last band, where a jump changes nothing', () => {
        const state = play(design(), [to(13), jump()]);
        expect('target' in state.awareness.jump).toBe(false);
        expect(state.ap.total).toBe(13);
        expect(state.log[1].changes).toEqual([]);
    });

    it('jumps to a named band, and does nothing when the total is already there', () => {
        expect(play(design(), [to(2), jump('roused')]).ap.total).toBe(12);
        const there = play(design(), [to(14), jump('roused')]);
        expect(there.ap.total).toBe(14);
        expect(there.log[1].changes).toEqual([]);
    });

    it('applies jump effects the same way', () => {
        expect(play(design(), [to(7), apReason('stir')]).ap.total).toBe(12);
        expect(play(design(), [to(7), apReason('alarm')]).ap.total).toBe(12);
        expect(play(design(), [to(13), apReason('alarm')]).ap.total).toBe(13);
    });

    it('asks before a second jump in the same round when the design says one jump per encounter', () => {
        const strict = design({ oncePerEncounter: true });
        expect(play(strict, []).awareness.jump.needsConfirmation).toBe(false);
        expect(play(strict, [jump()]).awareness.jump.needsConfirmation).toBe(true);
        expect(play(strict, [jump(), endRound()]).awareness.jump.needsConfirmation).toBe(false);
    });

    it('does not count a jump that moved nothing: in the last band, or to a band already reached', () => {
        const strict = design({ oncePerEncounter: true });
        expect(play(strict, [to(13), jump()]).awareness.jump.needsConfirmation).toBe(false);
        expect(play(strict, [to(13), jump('roused')]).awareness.jump.needsConfirmation).toBe(false);
        expect(play(strict, [to(2), jump('roused')]).awareness.jump.needsConfirmation).toBe(true);
    });

    it('still applies a second jump that is in the log', () => {
        expect(play(design({ oncePerEncounter: true }), [jump(), jump()]).ap.total).toBe(12);
    });

    it('never asks when the design allows any number of jumps, and does not count a jump made by an effect', () => {
        expect(play(design(), [jump()]).awareness.jump.needsConfirmation).toBe(false);
        expect(play(design({ oncePerEncounter: true }), [apReason('stir')]).awareness.jump.needsConfirmation).toBe(
            false,
        );
    });
});

describe('the clock', () => {
    it('advances the round and adds 1 visible AP on End round, the core rule', () => {
        const state = play({}, [endRound(), endRound()]);
        expect(state).toMatchObject({
            round: 3,
            ap: { visible: 2, hidden: 0 },
            clock: { paused: false, nextAmount: 1 },
        });
        expect(state.log[0].changes).toEqual([
            { kind: 'ap', pool: 'visible', amount: 1 },
            { kind: 'round', round: 2 },
        ]);
    });

    it('says which round each event happened in', () => {
        const state = play({}, [adjustAp('visible', 1), endRound(), adjustAp('visible', 1), endRound(), endRound()]);
        expect(state.log.map((entry) => entry.round)).toEqual([1, 1, 2, 2, 3]);
    });

    it('adds the changed amount from the round the design names', () => {
        const design = {
            clock: {
                changes: [
                    { fromRound: 3, amount: 2 },
                    { fromRound: 5, amount: 0 },
                ],
            },
        };
        const rounds = (count: number) =>
            play(
                design,
                Array.from({ length: count }, () => endRound()),
            );
        expect(rounds(2).ap.visible).toBe(2);
        expect(rounds(2).clock.nextAmount).toBe(2);
        expect(rounds(4).ap.visible).toBe(6);
        expect(rounds(6).ap.visible).toBe(6);
    });

    it('adds nothing while the clock is switched off in the design, though rounds still advance', () => {
        const state = play({ clock: { enabled: false } }, [endRound()]);
        expect(state).toMatchObject({ round: 2, ap: { visible: 0 }, clock: { nextAmount: 0 } });
    });

    it('adds nothing while the GM has the clock paused, and starts again on resume', () => {
        const state = play({}, [clockPause(true), endRound(), clockPause(false), endRound()]);
        expect(state).toMatchObject({ round: 3, ap: { visible: 1 }, clock: { paused: false } });
        expect(state.log[0].changes).toEqual([{ kind: 'clock', paused: true }]);
        expect(play({}, [clockPause(true)]).clock).toEqual({ paused: true, nextAmount: 0 });
        expect(play({}, [clockPause(false)]).log[0].changes).toEqual([]);
    });
});

describe('AP reasons and fights', () => {
    const design = {
        awareness: awareness({ reasons: [reason('fight', [ap(2)], true), reason('noise', [ap(1)])] }),
        opportunities: [
            { id: 'hide', name: 'Hide', availability: 'oncePerFight' as const, automaticResult: {} },
            { id: 'keys', name: 'Keys', automaticResult: {} },
        ],
    };

    it('applies the effects of the reason', () => {
        expect(play(design, [apReason('fight'), apReason('noise')]).ap.visible).toBe(3);
    });

    it('knows for each opportunity whether a fight has happened since it was last used', () => {
        expect(play(design, []).opportunities).toEqual({
            hide: { fightSinceLastUse: false },
            keys: { fightSinceLastUse: false },
        });
        expect(play(design, [apReason('noise')]).opportunities.hide.fightSinceLastUse).toBe(false);
        expect(play(design, [apReason('fight')]).opportunities.hide.fightSinceLastUse).toBe(true);
    });
});

describe('effects of results and of obstacles that complete themselves', () => {
    const design = {
        flags: [
            { id: 'alarm', label: 'Alarm' },
            { id: 'blown', label: 'Blown' },
        ],
        awareness: awareness(),
        obstacles: [
            gate({
                options: [
                    optionInput('pick'),
                    optionInput('force', { onSuccess: [ap(1), { kind: 'bonusNote', text: 'Everyone heard that' }] }),
                ],
                results: {
                    criticalFailure: {
                        effects: [
                            { kind: 'setFlag', flag: 'alarm' },
                            { kind: 'ip', obstacle: 'grate', amount: 1 },
                        ],
                    },
                },
            }),
            {
                id: 'grate',
                name: 'Grate',
                scope: 'group' as const,
                ip: 2,
                options: twoOptions(),
                autoComplete: {
                    when: { kind: 'flag', flag: 'blown' } as never,
                    effects: [{ kind: 'jumpToBand', band: 'roused' }] as never,
                },
            },
            {
                id: 'vault',
                name: 'Vault',
                scope: 'group' as const,
                ip: 2,
                options: twoOptions(),
                autoComplete: {
                    when: { kind: 'bandReached', band: 'roused' } as never,
                    effects: [{ kind: 'setFlag', flag: 'alarm' }] as never,
                },
            },
        ],
    };

    it('applies the effects an obstacle adds to a degree, on top of the core result', () => {
        const state = play(design, [result('gate', 'criticalFailure')]);
        expect(state.flags.alarm).toBe(true);
        expect(state.log[0].changes).toEqual([
            { kind: 'ap', pool: 'visible', amount: 2 },
            { kind: 'flag', flag: 'alarm', value: true },
            { kind: 'ip', obstacle: 'grate', amount: 1 },
        ]);
    });

    it('applies the effects of a loud option on each success that names it, and only then', () => {
        expect(play(design, [result('gate', 'success')]).ap.visible).toBe(0);
        expect(play(design, [result('gate', 'failure', { option: 'force' })]).ap.visible).toBe(1);
        const loud = play(design, [
            result('gate', 'success', { option: 'force' }),
            result('gate', 'criticalSuccess', { option: 'force' }),
        ]);
        expect(loud.ap.visible).toBe(2);
        expect(loud.log[0].changes).toEqual([
            { kind: 'ip', obstacle: 'gate', amount: 1 },
            { kind: 'ap', pool: 'visible', amount: 1 },
            { kind: 'bonusNote', text: 'Everyone heard that' },
        ]);
    });

    it('overcomes an obstacle whose condition holds, applies its effects, and lets those complete another', () => {
        const state = play(design, [flagChange('blown', true)]);
        expect(state.obstacles.grate).toMatchObject({ status: 'overcome', ip: 0 });
        expect(state.obstacles.vault.status).toBe('overcome');
        expect(state.ap.total).toBe(12);
        expect(state.flags.alarm).toBe(true);
        expect(state.log[0].changes).toEqual([
            { kind: 'flag', flag: 'blown', value: true },
            { kind: 'ap', pool: 'visible', amount: 12 },
            { kind: 'flag', flag: 'alarm', value: true },
            { kind: 'obstacleOvercome', obstacle: 'grate' },
            { kind: 'obstacleOvercome', obstacle: 'vault' },
            { kind: 'thresholdReached', threshold: 'uneasy-1' },
            { kind: 'thresholdReached', threshold: 'uneasy-2' },
            { kind: 'thresholdReached', threshold: 'roused-1' },
        ]);
    });

    it('applies those effects once, and keeps the obstacle overcome when the condition stops holding', () => {
        const state = play(design, [
            flagChange('blown', true),
            flagChange('blown', false),
            to(-12),
            flagChange('blown', true),
        ]);
        expect(state.obstacles.grate.status).toBe('overcome');
        expect(state.ap.total).toBe(0);
    });

    it('ignores an effect that points at something the design lacks', () => {
        const broken = {
            awareness: awareness({
                reasons: [
                    reason('odd', [
                        { kind: 'ip', obstacle: 'nowhere', amount: 1 },
                        { kind: 'setFlag', flag: 'nowhere' },
                        { kind: 'jumpToBand', band: 'nowhere' },
                        ap(1),
                    ]),
                ],
            }),
        };
        const state = play(broken, [apReason('odd')]);
        expect(state.log[0].changes).toEqual([{ kind: 'ap', pool: 'visible', amount: 1 }]);
        expect(state.flags).toEqual({});
    });
});
