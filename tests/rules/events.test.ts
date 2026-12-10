import { describe, expect, it } from 'vitest';
import * as events from '../../src/rules/events';
import type { LogEvent } from '../../src/rules/schema/events';
import { parseRun } from '../../src/rules/schema/run';

const stamp = { id: 'e1', seq: 4, time: 1000, user: 'gm' };

describe('event constructors', () => {
    it.each<[string, LogEvent, Record<string, unknown>]>([
        ['start with an option', events.startEvent(stamp, 'quiet'), { kind: 'start', startOption: 'quiet' }],
        ['start without one', events.startEvent(stamp), { kind: 'start' }],
        ['phase change', events.phaseChangeEvent(stamp, 'ended'), { kind: 'phaseChange', phase: 'ended' }],
        [
            'result from a button',
            events.resultEvent(stamp, { target: 'gate', degree: 'success' }),
            { kind: 'result', target: 'gate', degree: 'success', source: 'button' },
        ],
        [
            'result from chat, with its option and PC',
            events.resultEvent(stamp, { target: 'gate', degree: 'failure', option: 'pick', pc: 'pc1', source: 'chat' }),
            { kind: 'result', target: 'gate', degree: 'failure', option: 'pick', pc: 'pc1', source: 'chat' },
        ],
        [
            'IP adjustment',
            events.adjustIpEvent(stamp, { obstacle: 'gate', amount: -1 }),
            { kind: 'adjustIp', obstacle: 'gate', amount: -1 },
        ],
        [
            'IP adjustment for one PC',
            events.adjustIpEvent(stamp, { obstacle: 'gate', amount: 1, pc: 'pc1' }),
            { kind: 'adjustIp', obstacle: 'gate', amount: 1, pc: 'pc1' },
        ],
        ['AP adjustment', events.adjustApEvent(stamp, 'hidden', 2), { kind: 'adjustAp', pool: 'hidden', amount: 2 }],
        [
            'off-card progress',
            events.adjustProgressEvent(stamp, 'vault', 1),
            { kind: 'adjustProgress', objective: 'vault', amount: 1 },
        ],
        [
            'PC marked done',
            events.markPcDoneEvent(stamp, { objective: 'in', pc: 'pc1' }),
            { kind: 'markPcDone', objective: 'in', pc: 'pc1', marked: true },
        ],
        [
            'PC unmarked',
            events.markPcDoneEvent(stamp, { objective: 'in', pc: 'pc1', marked: false }),
            { kind: 'markPcDone', objective: 'in', pc: 'pc1', marked: false },
        ],
        [
            'obstacle marked overcome',
            events.markObstacleOvercomeEvent(stamp, 'gate'),
            { kind: 'markObstacleOvercome', obstacle: 'gate', marked: true },
        ],
        [
            'objective unmarked',
            events.markObjectiveCompleteEvent(stamp, 'in', false),
            { kind: 'markObjectiveComplete', objective: 'in', marked: false },
        ],
        ['end round', events.endRoundEvent(stamp), { kind: 'endRound' }],
        ['clock pause', events.clockPauseEvent(stamp, true), { kind: 'clockPause', paused: true }],
        ['AP reason', events.apReasonEvent(stamp, 'fight'), { kind: 'apReason', reason: 'fight' }],
        ['jump to a named band', events.jumpEvent(stamp, 'roused'), { kind: 'jump', band: 'roused' }],
        [
            'flag change',
            events.flagChangeEvent(stamp, 'warned', true),
            { kind: 'flagChange', flag: 'warned', value: true },
        ],
        [
            'option effect',
            events.applyOptionEffectEvent(stamp, 'gate', 'force'),
            { kind: 'applyOptionEffect', target: 'gate', option: 'force' },
        ],
        [
            'option effect for a PC',
            events.applyOptionEffectEvent(stamp, 'gate', 'force', 'pc1'),
            { kind: 'applyOptionEffect', target: 'gate', option: 'force', pc: 'pc1' },
        ],
        [
            'Edge Point grant',
            events.edgePointGrantEvent(stamp, { name: 'Pass', playerText: '', gmTruth: '', kind: 'good' }),
            { kind: 'edgePointGrant', edgePoint: { name: 'Pass', playerText: '', gmTruth: '', kind: 'good' } },
        ],
        [
            'Edge Point grant from the library',
            events.edgePointGrantEvent(stamp, { name: 'Pass', playerText: '', gmTruth: '', kind: 'dud' }, 'pass'),
            {
                kind: 'edgePointGrant',
                edgePoint: { name: 'Pass', playerText: '', gmTruth: '', kind: 'dud' },
                libraryId: 'pass',
            },
        ],
        [
            'Edge Point grant to a holder',
            events.edgePointGrantEvent(
                stamp,
                { name: 'Pass', playerText: '', gmTruth: '', kind: 'good' },
                undefined,
                'pc1',
            ),
            {
                kind: 'edgePointGrant',
                edgePoint: { name: 'Pass', playerText: '', gmTruth: '', kind: 'good' },
                holder: 'pc1',
            },
        ],
        [
            'Edge Point holder',
            events.edgePointHolderEvent(stamp, 'e7', 'pc2'),
            { kind: 'edgePointHolder', edgePoint: 'e7', holder: 'pc2' },
        ],
        [
            'Edge Point with no holder',
            events.edgePointHolderEvent(stamp, 'e7'),
            { kind: 'edgePointHolder', edgePoint: 'e7' },
        ],
        ['Edge Point spend', events.edgePointSpendEvent(stamp, 'e7'), { kind: 'edgePointSpend', edgePoint: 'e7' }],
        [
            'Edge Point reveal',
            events.edgePointRevealEvent(stamp, 'e7', 'holder'),
            { kind: 'edgePointReveal', edgePoint: 'e7', to: 'holder' },
        ],
        [
            'preparation result',
            events.preparationResultEvent(stamp, { activity: 'scout', degree: 'success', pc: 'pc1' }),
            { kind: 'preparationResult', activity: 'scout', degree: 'success', pc: 'pc1' },
        ],
        ['extra day', events.extraDayEvent(stamp, 'second-day'), { kind: 'extraDay', extraDay: 'second-day' }],
        [
            'complication triggered',
            events.complicationTriggeredEvent(stamp, 'dog'),
            { kind: 'complicationTriggered', complication: 'dog' },
        ],
        [
            'complication triggered for a PC',
            events.complicationTriggeredEvent(stamp, 'dog', 'pc1'),
            { kind: 'complicationTriggered', complication: 'dog', pc: 'pc1' },
        ],
        [
            'complication PC',
            events.complicationPcEvent(stamp, 'dog', 'pc2'),
            { kind: 'complicationPc', complication: 'dog', pc: 'pc2' },
        ],
        [
            'complication dismissed',
            events.complicationDismissedEvent(stamp, 'dog', { active: true, triggeredBy: 'e4' }),
            { kind: 'complicationDismissed', complication: 'dog', was: 'waiting', triggeredBy: 'e4' },
        ],
        [
            'complication resolved without a check',
            events.complicationResolvedEvent(stamp, { complication: 'dog' }),
            { kind: 'complicationResolved', complication: 'dog' },
        ],
        [
            'complication resolved by a check',
            events.complicationResolvedEvent(stamp, {
                complication: 'dog',
                degree: 'failure',
                option: 'run',
                pc: 'pc1',
            }),
            { kind: 'complicationResolved', complication: 'dog', degree: 'failure', option: 'run', pc: 'pc1' },
        ],
        [
            'group-scored complication resolved',
            events.complicationGroupResolvedEvent(stamp, { complication: 'dog', successes: 2, rollers: 4 }),
            { kind: 'complicationGroupResolved', complication: 'dog', successes: 2, rollers: 4 },
        ],
        [
            'opportunity result',
            events.opportunityResultEvent(stamp, { opportunity: 'keys', degree: 'success', pc: 'pc1' }),
            { kind: 'opportunityResult', opportunity: 'keys', degree: 'success', pc: 'pc1' },
        ],
        ['timer start', events.timerStartEvent(stamp, 'bell'), { kind: 'timerStart', timer: 'bell' }],
        [
            'timer effects applied',
            events.timerEffectsAppliedEvent(stamp, 'bell', { status: 'fired', startedBy: 'e2' }),
            { kind: 'timerEffectsApplied', timer: 'bell', was: 'fired', startedBy: 'e2' },
        ],
        [
            'timer dismissed',
            events.timerDismissedEvent(stamp, 'bell', { status: 'fired', startedBy: null }),
            { kind: 'timerDismissed', timer: 'bell', was: 'fired', startedBy: null },
        ],
    ])('builds a %s event that the run schema stores unchanged', (_label, event, fields) => {
        expect(event).toStrictEqual({ ...stamp, undone: false, ...fields });
        expect(parseRun({ schemaVersion: 1, designId: 'journal1', log: { e1: event } })).toStrictEqual({
            ok: true,
            run: { schemaVersion: 1, designId: 'journal1', partyId: null, hasActed: [], log: { e1: event } },
        });
    });
});

describe('the order of a log', () => {
    const at = (id: string, seq: number) => events.endRoundEvent({ id, seq, time: 0, user: 'gm' });

    it('starts sequence numbers at 1 and continues after the highest one', () => {
        expect(events.nextSequence({})).toBe(1);
        expect(events.nextSequence({ a: at('a', 3), b: at('b', 7), c: at('c', 5) })).toBe(8);
    });

    it('replays by sequence number, and by id when two clients took the same number', () => {
        const log = { z: at('z', 2), b: at('b', 3), a: at('a', 3), B: at('B', 3), y: at('y', 1) };
        expect(events.inReplayOrder(log).map((event) => event.id)).toEqual(['y', 'z', 'B', 'a', 'b']);
    });
});
