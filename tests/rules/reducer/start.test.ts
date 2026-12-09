import { describe, expect, it } from 'vitest';
import { endRound, flagChange, phaseChange, play, result, start } from './helpers';

const prepared = { preparation: { activities: [{ id: 'scout', name: 'Scout' }] } };
const options = {
    flags: [
        { id: 'warned', label: 'Warned' },
        { id: 'lit', label: 'Lit', initial: true },
    ],
    objectives: [
        { id: 'in', name: 'In', obstacles: [] },
        { id: 'out', name: 'Out', obstacles: [] },
    ],
    startOptions: [
        { id: 'quiet', label: 'Quiet' },
        {
            id: 'loud',
            label: 'Loud',
            ap: 3,
            minimumAp: 2,
            setFlags: [{ flag: 'warned' }, { flag: 'lit', value: false }],
            skipObjectives: ['out'],
        },
    ],
};

describe('a run before anything has happened', () => {
    it('is in round 1 with no Awareness Points, nothing started and an empty log', () => {
        expect(play({}, [])).toMatchObject({
            phase: 'infiltration',
            started: false,
            round: 1,
            ap: { visible: 0, hidden: 0, total: 0 },
            flags: {},
            log: [],
            orphans: [],
        });
    });

    it('begins in the preparation phase when the design has preparation activities', () => {
        expect(play(prepared, []).phase).toBe('preparation');
    });

    it('gives every flag its initial value', () => {
        expect(play(options, []).flags).toEqual({ warned: false, lit: true });
    });
});

describe('start', () => {
    it('moves a prepared run to the infiltration phase', () => {
        const state = play(prepared, [start()]);
        expect(state).toMatchObject({ phase: 'infiltration', started: true });
        expect(state.log[0].changes).toEqual([{ kind: 'phase', phase: 'infiltration' }]);
    });

    it('applies the start option: starting AP, minimum AP, flags and skipped objectives', () => {
        const state = play(options, [start('loud')]);
        expect(state).toMatchObject({
            started: true,
            startOption: 'loud',
            ap: { visible: 3, hidden: 0, total: 3, floor: 2 },
            flags: { warned: true, lit: false },
        });
        expect(state.objectives.out.skipped).toBe(true);
        expect(state.objectives.in.skipped).toBe(false);
        expect(state.log[0].changes).toEqual([
            { kind: 'ap', pool: 'visible', amount: 3 },
            { kind: 'flag', flag: 'warned', value: true },
            { kind: 'flag', flag: 'lit', value: false },
        ]);
    });

    it('leaves a quiet start option at no AP and no floor', () => {
        expect(play(options, [start('quiet')])).toMatchObject({ startOption: 'quiet', ap: { total: 0, floor: 0 } });
    });

    it('starts without an option when the design offers none', () => {
        const state = play({}, [start()]);
        expect(state.started).toBe(true);
        expect('startOption' in state).toBe(false);
    });

    it('ignores a second start, so the starting AP is never added twice', () => {
        const state = play(options, [start('loud'), start('quiet')]);
        expect(state).toMatchObject({ startOption: 'loud', ap: { total: 3 } });
        expect(state.log[1].changes).toEqual([]);
    });
});

describe('what the GM may do before the start', () => {
    const design = {
        ...prepared,
        obstacles: [{ id: 'gate', name: 'Gate', scope: 'group' as const, ip: 2, options: [] }],
    };

    it('applies results and adjustments in the preparation phase too, since the phase gates nothing', () => {
        const state = play(design, [result('gate', 'success'), result('gate', 'failure'), endRound()]);
        expect(state).toMatchObject({ phase: 'preparation', started: false, round: 2, ap: { visible: 2 } });
        expect(state.obstacles.gate.ip).toBe(1);
    });
});

describe('phase and flag changes', () => {
    it('sets the phase the GM chose', () => {
        const state = play({}, [phaseChange('ended')]);
        expect(state.phase).toBe('ended');
        expect(state.log[0].changes).toEqual([{ kind: 'phase', phase: 'ended' }]);
    });

    it('records no change when the phase is already the one chosen', () => {
        expect(play({}, [phaseChange('infiltration')]).log[0].changes).toEqual([]);
    });

    it('sets a flag, and records nothing when it already has that value', () => {
        const state = play(options, [flagChange('warned', true), flagChange('warned', true), flagChange('lit', false)]);
        expect(state.flags).toEqual({ warned: true, lit: false });
        expect(state.log.map((entry) => entry.changes)).toEqual([
            [{ kind: 'flag', flag: 'warned', value: true }],
            [],
            [{ kind: 'flag', flag: 'lit', value: false }],
        ]);
    });
});
