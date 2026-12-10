import { describe, expect, it } from 'vitest';
import { endRoundEvent, timerDismissedEvent, timerEffectsAppliedEvent } from '../../../src/rules/events';
import { reduce } from '../../../src/rules/reducer';
import { design as designOf } from '../helpers';
import {
    adjustAp,
    apReason,
    endRound,
    logOf,
    partyOf,
    play,
    timerDismissed,
    timerEffectsApplied,
    timerStart,
    undo,
} from './helpers';

const alarm = [
    { kind: 'ap', amount: 3 },
    { kind: 'encounterNote', text: 'The watch arrives' },
];
const reason = (id: string, effects: object[]) => ({ id, label: id, effects: effects as never });
const design = {
    flags: [{ id: 'flooded', label: 'Flooded' }],
    awareness: {
        failAt: 30,
        bands: [
            { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
            { id: 'roused', name: 'Roused', thresholds: [{ id: 'roused-1', from: 5 }] },
        ],
        reasons: [
            reason('ring', [{ kind: 'startTimer', timer: 'bell' }]),
            reason('wave', [{ kind: 'startTimer', timer: 'tide' }]),
            reason('odd', [{ kind: 'startTimer', timer: 'nowhere' }]),
        ],
    },
    timers: [
        { id: 'bell', name: 'Bell', rounds: 2, effects: alarm as never, startsWhen: { threshold: 'roused-1' } },
        { id: 'tide', name: 'Tide', rounds: 1, effects: [{ kind: 'setFlag' as const, flag: 'flooded' }] },
        { id: 'loop', name: 'Loop', rounds: 1, effects: [{ kind: 'startTimer' as const, timer: 'loop' }] },
    ],
};

describe('starting a timer', () => {
    it('has every timer idle and nothing needing attention before anything starts one', () => {
        const state = play(design, []);
        expect(state.timers).toEqual({ bell: { status: 'idle' }, tide: { status: 'idle' }, loop: { status: 'idle' } });
        expect(state.attention).toEqual([]);
    });

    it('starts by an effect with its full length', () => {
        const state = play(design, [apReason('wave')]);
        expect(state.timers.tide).toMatchObject({ status: 'running', roundsLeft: 1 });
        expect(state.log[0].changes).toEqual([{ kind: 'timerStarted', timer: 'tide' }]);
    });

    it('starts by the hand of the GM', () => {
        expect(play(design, [timerStart('bell')]).timers.bell).toMatchObject({ status: 'running', roundsLeft: 2 });
    });

    it('starts by itself as part of the event that first reaches its threshold', () => {
        expect(play(design, [adjustAp('visible', 4)]).timers.bell.status).toBe('idle');
        const state = play(design, [adjustAp('visible', 5)]);
        expect(state.timers.bell).toMatchObject({ status: 'running', roundsLeft: 2 });
        expect(state.log[0].changes).toEqual([
            { kind: 'ap', pool: 'visible', amount: 5 },
            { kind: 'thresholdReached', threshold: 'roused-1' },
            { kind: 'timerStarted', timer: 'bell' },
        ]);
    });

    it('does not start again when the total returns to the threshold', () => {
        const state = play(design, [
            adjustAp('visible', 5),
            timerDismissed('bell', 'running'),
            adjustAp('visible', -5),
            adjustAp('visible', 5),
        ]);
        expect(state.timers.bell.status).toBe('idle');
    });

    it('leaves a running timer alone when something starts it again', () => {
        const state = play(design, [timerStart('bell'), endRound(), apReason('ring'), timerStart('bell')]);
        expect(state.timers.bell).toMatchObject({ status: 'running', roundsLeft: 1 });
        expect(state.log[2].changes).toEqual([]);
        expect(state.log[3].changes).toEqual([]);
    });

    it('ignores an effect that starts a timer the design lacks', () => {
        expect(play(design, [apReason('odd')]).log[0].changes).toEqual([]);
    });
});

describe('a timer counting down', () => {
    it('loses a round on each End round and fires at none left, waiting for the GM with its effects listed', () => {
        const running = play(design, [timerStart('bell'), endRound()]);
        expect(running.timers.bell).toMatchObject({ status: 'running', roundsLeft: 1 });
        expect(running.attention).toEqual([]);

        const fired = play(design, [timerStart('bell'), endRound(), endRound()]);
        expect(fired.timers.bell).toMatchObject({ status: 'fired' });
        expect(fired.attention).toEqual([
            {
                kind: 'timer',
                timer: 'bell',
                effects: [{ kind: 'ap', amount: 3, pool: 'visible' }, alarm[1]],
            },
        ]);
        expect(fired.log[2].changes).toContainEqual({ kind: 'timerFired', timer: 'bell' });
    });

    it('applies nothing when it fires', () => {
        const state = play({ ...design, clock: { enabled: false } }, [timerStart('bell'), endRound(), endRound()]);
        expect(state.ap.total).toBe(0);
    });

    it('keeps waiting, without counting further, until the GM deals with it', () => {
        const state = play(design, [timerStart('tide'), endRound(), endRound(), endRound()]);
        expect(state.timers.tide).toMatchObject({ status: 'fired' });
        expect(state.attention).toHaveLength(1);
    });

    it('does not lose a round to the End round whose own clock started it', () => {
        const state = play(design, [adjustAp('visible', 4), endRound()]);
        expect(state.ap.total).toBe(5);
        expect(state.timers.bell).toMatchObject({ status: 'running', roundsLeft: 2 });
    });

    it('lists fired timers in the order they fired', () => {
        const state = play(design, [timerStart('bell'), endRound(), timerStart('tide'), endRound()]);
        expect(state.attention.map((item) => item.kind === 'timer' && item.timer)).toEqual(['bell', 'tide']);
    });
});

describe('dealing with a fired timer', () => {
    const fired = [timerStart('bell'), endRound(), endRound()];
    const quiet = { ...design, clock: { enabled: false } };

    it('applies its effects when the GM says so, shows its reminders, and clears it', () => {
        const state = play(quiet, [...fired, timerEffectsApplied('bell')]);
        expect(state.ap.total).toBe(3);
        expect(state.timers.bell).toEqual({ status: 'idle' });
        expect(state.attention).toEqual([]);
        expect(state.log[3].changes).toEqual([
            { kind: 'timerCleared', timer: 'bell' },
            { kind: 'ap', pool: 'visible', amount: 3 },
            { kind: 'encounterNote', text: 'The watch arrives' },
        ]);
    });

    it('clears it without applying anything when the GM dismisses it', () => {
        const state = play(quiet, [...fired, timerDismissed('bell', 'fired')]);
        expect(state.ap.total).toBe(0);
        expect(state.timers.bell).toEqual({ status: 'idle' });
        expect(state.attention).toEqual([]);
        expect(state.log[3].changes).toEqual([{ kind: 'timerCleared', timer: 'bell' }]);
    });

    it('lets the GM stop a timer that is still running', () => {
        const state = play(quiet, [timerStart('bell'), timerDismissed('bell', 'running'), endRound(), endRound()]);
        expect(state.timers.bell).toEqual({ status: 'idle' });
        expect(state.attention).toEqual([]);
    });

    it('applies nothing for a timer that has not fired: one still running, or one never started', () => {
        const running = play(quiet, [timerStart('tide'), timerEffectsApplied('tide')]);
        expect(running.flags.flooded).toBe(false);
        expect(running.timers.tide).toMatchObject({ status: 'running', roundsLeft: 1 });
        expect(running.log[1].changes).toEqual([]);

        const idle = play(quiet, [timerEffectsApplied('bell')]);
        expect(idle.ap.total).toBe(0);
        expect(idle.log[0].changes).toEqual([]);
    });

    it('applies the effects once when the GM clicks twice', () => {
        const state = play(quiet, [...fired, timerEffectsApplied('bell'), timerEffectsApplied('bell')]);
        expect(state.ap.total).toBe(3);
        expect(state.log[4].changes).toEqual([]);
    });

    it('applies nothing once the End round that fired the timer is undone', () => {
        const log = logOf(timerStart('tide'), endRound(), timerEffectsApplied('tide'));
        expect(reduce(designOf(quiet), partyOf(), log).flags.flooded).toBe(true);
        const undone = reduce(designOf(quiet), partyOf(), undo(log, 'e2'));
        expect(undone.flags.flooded).toBe(false);
        expect(undone.timers.tide).toMatchObject({ status: 'running', roundsLeft: 1 });
    });

    it('can start again once cleared, even by its own effects', () => {
        const again = play(quiet, [...fired, timerDismissed('bell', 'fired'), timerStart('bell')]);
        expect(again.timers.bell).toMatchObject({ status: 'running', roundsLeft: 2 });
        const looping = play(quiet, [timerStart('loop'), endRound(), timerEffectsApplied('loop')]);
        expect(looping.timers.loop).toMatchObject({ status: 'running', roundsLeft: 1 });
    });

    it('records nothing for a dismissal of a timer that is not running', () => {
        expect(play(quiet, [timerDismissed('bell', 'running')]).log[0].changes).toEqual([]);
        expect(play(quiet, [timerDismissed('bell', 'fired')]).log[0].changes).toEqual([]);
    });
});

describe('a dismissal and the timer as the GM saw it', () => {
    // The GM dismisses what is on the screen: a timer that has fired, or one that is still running. A dismissal
    // only does on replay what it did then, so that an undo before it cannot turn one into the other.
    const twoBells = {
        ...design,
        clock: { enabled: false },
        timers: [
            { id: 'bell', name: 'Bell', rounds: 1, effects: alarm as never, startsWhen: { threshold: 'roused-1' } },
            { id: 'gong', name: 'Gong', rounds: 1, startsWhen: { threshold: 'roused-1' } },
        ],
    };
    const log = logOf(adjustAp('visible', 5), endRound(), timerEffectsApplied('bell'), timerDismissed('gong', 'fired'));
    const state = (of: typeof log) => reduce(designOf(twoBells), partyOf(), of);

    it('clears a fired timer, and leaves it running when the End round that fired it is undone', () => {
        expect(state(log).timers).toMatchObject({ bell: { status: 'idle' }, gong: { status: 'idle' } });
        const undone = state(undo(log, 'e2'));
        expect(undone.timers).toMatchObject({
            bell: { status: 'running', roundsLeft: 1 },
            gong: { status: 'running', roundsLeft: 1 },
        });
        expect(undone.log.slice(2).map(({ changes }) => changes)).toEqual([[], []]);
    });

    it('still lets the GM stop a running timer on purpose, which does nothing to one that has since fired', () => {
        const stopped = logOf(adjustAp('visible', 5), timerDismissed('gong', 'running'));
        expect(state(stopped).timers.gong).toEqual({ status: 'idle' });
        const late = logOf(adjustAp('visible', 5), endRound(), timerDismissed('gong', 'running'));
        expect(state(late).timers.gong).toMatchObject({ status: 'fired' });
        expect(state(late).log[2].changes).toEqual([]);
    });
});

describe('an Apply or a dismissal and the start of the timer it was made on', () => {
    // A timer can be started, dealt with and started again. What the GM did to the second firing must not be done
    // to the first when an undo brings the first back.
    const quiet = { ...design, clock: { enabled: false } };
    const twice = (dealWith: (startedBy: string) => ReturnType<typeof timerStart>) =>
        logOf(
            timerStart('bell'),
            endRound(),
            endRound(),
            dealWith('e1'),
            timerStart('bell'),
            endRound(),
            endRound(),
            dealWith('e5'),
        );
    const state = (of: ReturnType<typeof twice>) => reduce(designOf(quiet), partyOf(), of);

    it('says what started a timer for as long as it runs or waits', () => {
        const started = play(quiet, [timerStart('bell')]);
        expect(started.timers.bell).toEqual({ status: 'running', roundsLeft: 2, startedBy: 'e1' });
        expect(play(quiet, [timerStart('bell'), endRound(), endRound()]).timers.bell).toEqual({
            status: 'fired',
            startedBy: 'e1',
        });
        expect(play(design, [adjustAp('visible', 5)]).timers.bell).toMatchObject({ startedBy: 'e1' });
    });

    it('leaves the first firing waiting when its dismissal is undone, whatever was done to the second', () => {
        const log = twice((startedBy) => timerDismissed('bell', 'fired', startedBy));
        expect(state(log).timers.bell).toEqual({ status: 'idle' });
        const undone = state(undo(log, 'e4'));
        expect(undone.timers.bell).toEqual({ status: 'fired', startedBy: 'e1' });
        expect(undone.log[7].changes).toEqual([]);
    });

    it('offers the effects of the first firing again when its Apply is undone', () => {
        const log = twice((startedBy) => timerEffectsApplied('bell', startedBy));
        expect(state(log).ap.total).toBe(6);
        const undone = state(undo(log, 'e4'));
        expect(undone.timers.bell).toEqual({ status: 'fired', startedBy: 'e1' });
        expect(undone.ap.total).toBe(0);
        expect(undone.attention).toEqual([{ kind: 'timer', timer: 'bell', effects: expect.any(Array) }]);
    });
});

describe('an event built from an entry the GM could not have acted on', () => {
    const quiet = { ...design, clock: { enabled: false } };
    const stamp = { id: 'e3', seq: 3, time: 3, user: 'gm' };
    const before = logOf(timerStart('bell'), endRound());

    it('cannot be built by the types, and is declined on replay when it is built all the same', () => {
        const running = play(quiet, [timerStart('bell'), endRound()]).timers.bell;
        expect(running).toEqual({ status: 'running', roundsLeft: 1, startedBy: 'e1' });
        // @ts-expect-error an Apply takes a timer that has fired
        const tooEarly = timerEffectsAppliedEvent(stamp, 'bell', running);
        expect(tooEarly).toMatchObject({ was: 'running', startedBy: 'e1' });
        // The timer then fires from the same start. The Apply was made on a running timer, and applies nothing.
        const firing = endRoundEvent({ id: 'e4', seq: 4, time: 4, user: 'gm' });
        const state = reduce(designOf(quiet), partyOf(), { ...before, e3: tooEarly, e4: firing });
        expect(state.timers.bell).toEqual({ status: 'fired', startedBy: 'e1' });
        expect(state.ap.total).toBe(0);
        expect(state.log[2].changes).toEqual([]);
        // @ts-expect-error a dismissal takes a timer that is running or has fired
        expect(timerDismissedEvent(stamp, 'bell', { status: 'idle' })).toMatchObject({ was: 'idle', startedBy: null });
    });

    it('builds from the entry of a fired timer and of a running one', () => {
        const fired = play(quiet, [timerStart('bell'), endRound(), endRound()]).timers.bell;
        if (fired.status !== 'fired') expect.fail('the timer has not fired');
        expect(timerEffectsAppliedEvent(stamp, 'bell', fired)).toMatchObject({ was: 'fired', startedBy: 'e1' });
        expect(timerDismissedEvent(stamp, 'bell', fired)).toMatchObject({ was: 'fired', startedBy: 'e1' });
    });
});

describe('timers under undo and a changed design', () => {
    it('never started when the event that reached its threshold is undone', () => {
        const log = logOf(adjustAp('visible', 5), endRound(), endRound());
        expect(reduce(designOf(design), partyOf(), log).timers.bell.status).toBe('fired');
        const undone = reduce(designOf(design), partyOf(), undo(log, 'e1'));
        expect(undone.timers.bell.status).toBe('idle');
        expect(undone.attention).toEqual([]);
    });

    it('lists the events of a timer the design no longer has as orphans', () => {
        const without = { ...design, timers: [design.timers[1]] };
        const state = play(without, [
            timerStart('bell'),
            timerEffectsApplied('bell'),
            timerDismissed('bell', 'running'),
        ]);
        expect(state.orphans.map((entry) => entry.missing)).toEqual([
            { expected: ['timer'], id: 'bell' },
            { expected: ['timer'], id: 'bell' },
            { expected: ['timer'], id: 'bell' },
        ]);
        expect(Object.keys(state.timers)).toEqual(['tide']);
    });
});
