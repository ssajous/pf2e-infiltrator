import { describe, expect, it } from 'vitest';
import { reduce } from '../../../src/rules/reducer';
import type { EventStamp, LogEvent } from '../../../src/rules/schema/events';
import { design, twoOptions } from '../helpers';
import {
    type Step,
    adjustAp,
    adjustIp,
    adjustProgress,
    apReason,
    endRound,
    flagChange,
    jump,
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

const bands = [
    { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
    { id: 'uneasy', name: 'Uneasy', thresholds: [{ id: 'uneasy-1', from: 4 }] },
    { id: 'roused', name: 'Roused', thresholds: [{ id: 'roused-1', from: 8, dcIncrease: 2 }] },
];
const obstacle = (id: string, ip: number, extra: object = {}) => ({
    id,
    name: id,
    scope: 'group' as const,
    ip,
    options: twoOptions(),
    ...extra,
});
const parts = {
    flags: [{ id: 'warned', label: 'Warned' }],
    startOptions: [{ id: 'quiet', label: 'Quiet' }],
    awareness: {
        failAt: 12,
        bands,
        floor: 'highestBandReached' as const,
        reasons: [
            { id: 'noise', label: 'Noise', effects: [{ kind: 'ap' as const, amount: 5 }] },
            { id: 'calm-down', label: 'Calm down', effects: [{ kind: 'ap' as const, amount: -9 }] },
        ],
    },
    obstacles: [obstacle('gate', 3), obstacle('hall', 2, { closedWhen: { kind: 'bandReached', band: 'uneasy' } })],
    objectives: [{ id: 'in', name: 'In', obstacles: ['gate', 'hall'] }],
};
const party = partyOf();
const raw =
    (fields: Record<string, unknown>): Step =>
    (stamp: EventStamp) =>
        ({ ...stamp, undone: false, ...fields }) as LogEvent;

describe('undo', () => {
    it('removes the effect of the undone event and keeps it in the log', () => {
        const log = logOf(result('gate', 'criticalSuccess'), result('gate', 'failure'));
        const state = reduce(design(parts), party, undo(log, 'e1'));
        expect(state.obstacles.gate.ip).toBe(0);
        expect(state.ap.visible).toBe(1);
        expect(state.log.map(({ event, changes }) => [event.id, event.undone, changes.length])).toEqual([
            ['e1', true, 0],
            ['e2', false, 1],
        ]);
    });

    it('lets a later result earn the IP that an undone earlier one had taken up to the cap', () => {
        const log = logOf(result('gate', 'criticalSuccess'), result('gate', 'criticalSuccess'));
        expect(reduce(design(parts), party, log).log[1].changes).toEqual([
            { kind: 'ip', obstacle: 'gate', amount: 1 },
            { kind: 'obstacleOvercome', obstacle: 'gate' },
        ]);
        const undone = reduce(design(parts), party, undo(log, 'e1'));
        expect(undone.obstacles.gate).toMatchObject({ ip: 2, status: 'open' });
        expect(undone.log[1].changes).toEqual([{ kind: 'ip', obstacle: 'gate', amount: 2 }]);
    });

    it('lowers the floor again when the event that reached a band is undone', () => {
        const log = logOf(apReason('noise'), apReason('calm-down'));
        expect(reduce(design(parts), party, log).ap).toMatchObject({ total: 4, floor: 4 });
        const withoutReduction = reduce(design(parts), party, undo(log, 'e2'));
        expect(withoutReduction.ap.total).toBe(5);
        const neverNoisy = reduce(design(parts), party, undo(log, 'e1'));
        expect(neverNoisy.ap).toMatchObject({ total: 0, floor: 0 });
        expect(neverNoisy.awareness.highestBand).toBe('calm');
    });

    it('reopens what a band had closed when the event that reached the band is undone', () => {
        const log = logOf(apReason('noise'), adjustAp('visible', -5));
        expect(reduce(design(parts), party, log).obstacles.hall.status).toBe('closed');
        const undone = reduce(design(parts), party, undo(log, 'e1'));
        expect(undone.obstacles.hall.status).toBe('open');
        expect(undone.awareness.track.map((step) => step.reached)).toEqual([true, false, false]);
    });

    it('gives the round back when an End round is undone, and renumbers what came after', () => {
        const log = logOf(endRound(), endRound(), adjustAp('visible', 1));
        const state = reduce(design(parts), party, undo(log, 'e1'));
        expect(state.round).toBe(2);
        expect(state.ap.visible).toBe(2);
        expect(state.log.map((entry) => entry.round)).toEqual([1, 1, 2]);
    });

    it('lets another start take effect once the first is undone', () => {
        const options = {
            startOptions: [
                { id: 'quiet', label: 'Quiet' },
                { id: 'loud', label: 'Loud', ap: 3 },
            ],
        };
        const log = logOf(start('quiet'), start('loud'));
        expect(reduce(design(options), party, undo(log, 'e1'))).toMatchObject({
            startOption: 'loud',
            ap: { total: 3 },
        });
    });
});

describe('replay against a changed design', () => {
    const played = logOf(
        result('gate', 'criticalSuccess'),
        result('gate', 'success'),
        result('hall', 'success'),
        result('hall', 'failure'),
    );

    it('keeps an event on an obstacle the design no longer has, without effect, and lists it as an orphan', () => {
        const without = {
            ...parts,
            obstacles: [parts.obstacles[0]],
            objectives: [{ id: 'in', name: 'In', obstacles: ['gate'] }],
        };
        const state = reduce(design(without), party, played);
        expect(state.ap.visible).toBe(0);
        expect(state.objectives.in.complete).toBe(true);
        expect(state.log).toHaveLength(4);
        expect(state.log[2]).toMatchObject({
            changes: [],
            missing: { expected: ['obstacle', 'complication'], id: 'hall' },
        });
        expect(state.orphans.map((entry) => entry.event.id)).toEqual(['e3', 'e4']);
        expect(state.orphans[0]).toBe(state.log[2]);
    });

    it('clamps IP to a requirement that was lowered', () => {
        const lowered = { ...parts, obstacles: [obstacle('gate', 2), parts.obstacles[1]] };
        const state = reduce(design(lowered), party, played);
        expect(state.obstacles.gate).toMatchObject({ ip: 2, need: 2, status: 'overcome' });
        expect(state.log.slice(0, 2).map((entry) => entry.changes)).toEqual([
            [
                { kind: 'ip', obstacle: 'gate', amount: 2 },
                { kind: 'obstacleOvercome', obstacle: 'gate' },
            ],
            [],
        ]);
    });

    it('evaluates bands again from the same Awareness Point history', () => {
        const log = logOf(apReason('noise'));
        expect(reduce(design(parts), party, log).awareness).toMatchObject({ band: 'uneasy', dcIncrease: 0 });
        const tighter = {
            ...parts,
            awareness: {
                ...parts.awareness,
                bands: [
                    bands[0],
                    { id: 'roused', name: 'Roused', thresholds: [{ id: 'roused-1', from: 5, dcIncrease: 2 }] },
                ],
            },
        };
        const state = reduce(design(tighter), party, log);
        expect(state.awareness).toMatchObject({ band: 'roused', dcIncrease: 2, highestBand: 'roused' });
        expect(state.log[0].changes).toContainEqual({ kind: 'thresholdReached', threshold: 'roused-1' });
    });

    it('changes what a scaled obstacle needs when the party changes size', () => {
        const scaled = { obstacles: [obstacle('gate', { base: 2, add: 1, beyond: 4 } as never)] };
        const log = logOf(result('gate', 'criticalSuccess'), result('gate', 'criticalSuccess'));
        expect(reduce(design(scaled), partyOf(4), log).obstacles.gate).toMatchObject({
            ip: 2,
            need: 2,
            status: 'overcome',
        });
        expect(reduce(design(scaled), partyOf(5), log).obstacles.gate).toMatchObject({
            ip: 3,
            need: 3,
            status: 'overcome',
        });
        expect(reduce(design(scaled), partyOf(7), log).obstacles.gate).toMatchObject({
            ip: 4,
            need: 5,
            status: 'open',
        });
    });

    it.each<[string, Step, object]>([
        ['an obstacle given IP', adjustIp({ obstacle: 'gone', amount: 1 }), { expected: ['obstacle'], id: 'gone' }],
        ['an obstacle marked overcome', markObstacleOvercome('gone'), { expected: ['obstacle'], id: 'gone' }],
        ['an objective given progress', adjustProgress('gone', 1), { expected: ['objective'], id: 'gone' }],
        ['an objective marked complete', markObjectiveComplete('gone'), { expected: ['objective'], id: 'gone' }],
        [
            'an objective a PC is marked done for',
            markPcDone({ objective: 'gone', pc: 'pc1' }),
            { expected: ['objective'], id: 'gone' },
        ],
        ['an AP reason', apReason('gone'), { expected: ['reason'], id: 'gone' }],
        ['a band to jump to', jump('gone'), { expected: ['band'], id: 'gone' }],
        ['a flag', flagChange('gone', true), { expected: ['flag'], id: 'gone' }],
        [
            'a complication',
            raw({ kind: 'complicationTriggered', complication: 'gone' }),
            { expected: ['complication'], id: 'gone' },
        ],
        [
            'an opportunity',
            raw({ kind: 'opportunityResult', opportunity: 'gone' }),
            { expected: ['opportunity'], id: 'gone' },
        ],
        [
            'an activity',
            raw({ kind: 'preparationResult', activity: 'gone', degree: 'success' }),
            { expected: ['activity'], id: 'gone' },
        ],
        ['a timer', raw({ kind: 'timerStart', timer: 'gone' }), { expected: ['timer'], id: 'gone' }],
    ])('lists an event that points at %s the design lacks as an orphan', (_label, step, missing) => {
        const state = play(parts, [step, adjustAp('visible', 1)]);
        expect(state.log[0]).toMatchObject({ changes: [], missing });
        expect(state.orphans).toEqual([state.log[0]]);
        expect(state.started).toBe(false);
        expect(state.ap.visible).toBe(1);
    });

    it('still starts the run when the start option of its start is gone, without what the option did', () => {
        const prepared = { ...parts, preparation: { activities: [{ id: 'scout', name: 'Scout' }] } };
        const state = play(prepared, [start('gone')]);
        expect(state).toMatchObject({ started: true, phase: 'infiltration', ap: { total: 0 } });
        expect('startOption' in state).toBe(false);
        expect(state.log[0]).toMatchObject({
            changes: [{ kind: 'phase', phase: 'infiltration' }],
            missing: { expected: ['startOption'], id: 'gone' },
        });
        expect(state.orphans).toEqual([state.log[0]]);
    });

    it('does not list an undone orphan, which needs no attention', () => {
        const log = logOf(flagChange('gone', true));
        const state = reduce(design(parts), party, undo(log, 'e1'));
        expect(state.orphans).toEqual([]);
        expect('missing' in state.log[0]).toBe(false);
    });
});

describe('events whose handling comes later', () => {
    const later = {
        ...parts,
        complications: [{ id: 'dog', name: 'Dog', ip: 2, automaticResult: {} }],
        opportunities: [{ id: 'hide', name: 'Hide', automaticResult: {} }],
        timers: [{ id: 'bell', name: 'Bell', rounds: 2 }],
        preparation: { activities: [{ id: 'scout', name: 'Scout' }] },
        awareness: { ...parts.awareness, reasons: [{ id: 'fight', label: 'Fight', effects: [], fight: true }] },
    };

    it.each<[string, Record<string, unknown>]>([
        ['an Edge Point spend', { kind: 'edgePointSpend', edgePoint: 'e9' }],
        ['an Edge Point reveal', { kind: 'edgePointReveal', edgePoint: 'e9', to: 'everyone' }],
        ['a complication triggered', { kind: 'complicationTriggered', complication: 'dog' }],
        ['a complication dismissed', { kind: 'complicationDismissed', complication: 'dog' }],
        ['a complication resolved', { kind: 'complicationResolved', complication: 'dog', degree: 'failure' }],
        [
            'a result on a complication with IP',
            { kind: 'result', target: 'dog', degree: 'criticalFailure', source: 'button' },
        ],
        ['an opportunity result', { kind: 'opportunityResult', opportunity: 'hide', degree: 'success' }],
        ['a preparation result', { kind: 'preparationResult', activity: 'scout', degree: 'criticalFailure' }],
    ])('keeps %s in the log and changes nothing', (_label, fields) => {
        const state = play(later, [raw(fields)]);
        expect(state.log).toHaveLength(1);
        expect(state.log[0].changes).toEqual([]);
        expect(state.orphans).toEqual([]);
        expect(state.ap.total).toBe(0);
    });

    it('notes the use of an opportunity, so that a fight after it counts', () => {
        const used = raw({ kind: 'opportunityResult', opportunity: 'hide', degree: 'success' });
        expect(play(later, [apReason('fight'), used]).opportunities.hide.fightSinceLastUse).toBe(false);
        expect(play(later, [apReason('fight'), used, apReason('fight')]).opportunities.hide.fightSinceLastUse).toBe(
            true,
        );
    });
});

describe('reduce as a pure function', () => {
    const steps = [
        start('quiet'),
        result('gate', 'criticalSuccess'),
        apReason('noise'),
        endRound(),
        flagChange('warned', true),
        jump('uneasy'),
    ];

    function deepFreeze<Value>(value: Value): Value {
        if (typeof value === 'object' && value !== null) Object.values(value).forEach(deepFreeze);
        return Object.freeze(value);
    }

    it('changes nothing it is given', () => {
        const frozen = [deepFreeze(design(parts)), deepFreeze(partyOf()), deepFreeze(logOf(...steps))] as const;
        expect(() => reduce(...frozen)).not.toThrow();
    });

    it('gives the same state every time', () => {
        const log = logOf(...steps);
        expect(reduce(design(parts), party, log)).toEqual(reduce(design(parts), party, log));
    });

    it('replays in sequence order whatever order the stored log lists its events in', () => {
        const log = logOf(...steps);
        const reversed = Object.fromEntries(Object.entries(log).reverse());
        expect(reduce(design(parts), party, reversed)).toEqual(reduce(design(parts), party, log));
    });

    it('returns plain data that survives JSON unchanged', () => {
        const orphaned = [...steps, flagChange('gone', true), result('gate', 'success', { pc: 'pc1' })];
        const state = play(parts, orphaned);
        expect(JSON.parse(JSON.stringify(state))).toStrictEqual(state);
    });
});
