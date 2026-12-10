import { describe, expect, it } from 'vitest';
import { firedTimerSeen, liveTimerSeen, waitingComplicationSeen } from '../../../src/ui/gm-view/actions/seen';
import { activeTimers, attentionModel } from '../../../src/ui/gm-view/models/attention';
import { adjustAp, endRound, start } from '../../rules/reducer/helpers';
import { inputOf, run } from './helpers';

describe('what a control was drawn with', () => {
    it('reads a timer and a complication back as the entry the event is built from', () => {
        expect(firedTimerSeen({ status: 'fired', startedBy: 'e2' })).toEqual({ status: 'fired', startedBy: 'e2' });
        expect(liveTimerSeen({ status: 'running', startedBy: '' })).toEqual({ status: 'running', startedBy: null });
        expect(waitingComplicationSeen({ triggeredBy: 'e4' })).toEqual({ active: true, triggeredBy: 'e4' });
    });

    it('says nothing for a control that cannot tell, so the click is refused rather than guessed', () => {
        // A Cancel drawn for a running timer cannot be read as an Apply on a fired one.
        expect(firedTimerSeen({ status: 'running', startedBy: 'e2' })).toBeUndefined();
        expect(liveTimerSeen({ status: 'idle', startedBy: 'e2' })).toBeUndefined();
        expect(liveTimerSeen({ status: 'running' })).toBeUndefined();
        expect(waitingComplicationSeen({})).toBeUndefined();
    });

    it('is what the models draw: a running timer with its start, a fired one, a complication with its trigger', () => {
        const roused = run(start('quiet-night'), adjustAp('visible', 10));
        expect(activeTimers(inputOf(roused))[0]).toMatchObject({ startedBy: 'e2' });
        const fired = run(start('quiet-night'), adjustAp('visible', 10), endRound(), endRound(), endRound());
        const rows = attentionModel(inputOf(fired));
        expect(rows.find((row) => row.kind === 'timer')).toMatchObject({ status: 'fired', startedBy: 'e2' });
        expect(rows.find((row) => row.kind === 'complication' && row.id === 'curious-porter')).toMatchObject({
            triggeredBy: 'e2',
        });
    });
});
