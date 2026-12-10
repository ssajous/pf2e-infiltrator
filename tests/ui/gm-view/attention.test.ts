import { describe, expect, it } from 'vitest';
import {
    activeTimers,
    attentionModel,
    idleTimerChoices,
    triggerChoices,
} from '../../../src/ui/gm-view/models/attention';
import { adjustAp, complicationPc, complicationResolved, endRound, result, start } from '../../rules/reducer/helpers';
import { example, inputOf, run } from './helpers';
import { reduce } from '../../../src/rules/reducer';
import { logOf } from '../../rules/reducer/helpers';

describe('attentionModel', () => {
    it('lists a triggered complication with its options at the DC in force, and its PC chips', () => {
        const state = run(start('quiet-night'), adjustAp('visible', 7));
        const [porter, lamps] = attentionModel(inputOf(state));
        expect(porter).toMatchObject({
            kind: 'complication',
            id: 'curious-porter',
            rollers: 'onePc',
            needsPc: true,
            automatic: false,
        });
        // The example raises complication DCs too: the level DC 20 plus the +1 in force.
        expect(porter.kind === 'complication' && porter.options.map(({ dc }) => dc)).toEqual([21, 21]);
        expect(lamps).toMatchObject({ kind: 'complication', id: 'lamps-relit', automatic: true, needsPc: false });
    });

    it('marks the PC a one-PC complication falls on', () => {
        const state = run(start('quiet-night'), adjustAp('visible', 4), complicationPc('curious-porter', 'pc3'));
        const [porter] = attentionModel(inputOf(state));
        expect(porter.kind === 'complication' && porter.pcs.filter(({ picked }) => picked).map(({ id }) => id)).toEqual(
            ['pc3'],
        );
        expect(porter).toMatchObject({ needsPc: false });
    });

    it('offers group scoring by count of successes, and fired timers with what Apply does', () => {
        const roused = run(start('quiet-night'), adjustAp('visible', 10));
        const rows = attentionModel(inputOf(roused));
        expect(rows.map((row) => row.id)).toEqual(['curious-porter', 'lamps-relit', 'roll-call']);
        expect(rows[2]).toMatchObject({
            rollers: 'groupScored',
            needsPc: false,
            pcs: [],
            group: { rollers: 4, counts: [0, 1, 2, 3, 4] },
        });
        const fired = run(start('quiet-night'), adjustAp('visible', 10), endRound(), endRound(), endRound());
        const timer = attentionModel(inputOf(fired)).find((row) => row.id === 'watch-sergeant');
        expect(timer).toEqual({
            kind: 'timer',
            id: 'watch-sergeant',
            status: 'fired',
            startedBy: 'e2',
            name: 'The Watch Sergeant Arrives',
            gmText: 'The house has sent a runner for the watch.',
            effects: [
                { kind: 'ap', details: { amount: 2, pool: 'visible' } },
                { kind: 'encounterNote', details: { text: 'A watch sergeant and two constables arrive.' } },
            ],
        });
    });

    it('asks for a PC on an every-PC complication, and marks who has had their result', () => {
        const state = run(start('quiet-night'), endRound(), endRound(), endRound());
        const patrol = attentionModel(inputOf(state, { pickedPcs: new Map([['watch-patrol', 'pc2']]) })).find(
            (row) => row.id === 'watch-patrol',
        );
        expect(patrol).toMatchObject({ rollers: 'everyPc', needsPc: false });
        expect(patrol?.kind === 'complication' && patrol.pcs.find(({ picked }) => picked)?.id).toBe('pc2');
    });

    it('lets a PC face an every-PC complication once: their chip is then off, and no longer counts as picked', () => {
        const state = run(
            start('quiet-night'),
            endRound(),
            endRound(),
            endRound(),
            complicationResolved({ complication: 'watch-patrol', degree: 'success', pc: 'pc2' }),
        );
        const patrol = attentionModel(inputOf(state, { pickedPcs: new Map([['watch-patrol', 'pc2']]) })).find(
            (row) => row.id === 'watch-patrol',
        );
        expect(patrol?.kind === 'complication' && patrol.pcs.find(({ id }) => id === 'pc2')).toMatchObject({
            resolved: true,
            disabled: true,
            picked: false,
        });
        expect(patrol).toMatchObject({ needsPc: true });
        expect(patrol?.kind === 'complication' && patrol.pc).toBeUndefined();
    });

    it('does not count a picked PC who has left the party', () => {
        const state = run(start('quiet-night'), endRound(), endRound(), endRound());
        const patrol = attentionModel(inputOf(state, { pickedPcs: new Map([['watch-patrol', 'gone']]) })).find(
            (row) => row.id === 'watch-patrol',
        );
        expect(patrol).toMatchObject({ needsPc: true });
    });

    it('keeps the count of successes the GM picked', () => {
        const state = run(start('quiet-night'), adjustAp('visible', 10));
        const rollCall = attentionModel(inputOf(state, { groupSuccesses: new Map([['roll-call', 3]]) })).find(
            (row) => row.id === 'roll-call',
        );
        expect(rollCall).toMatchObject({ group: { selected: 3 } });
    });

    it('never offers more successes than PCs roll, after the party shrinks', () => {
        const state = run(start('quiet-night'), adjustAp('visible', 10));
        const input = inputOf(state, { groupSuccesses: new Map([['roll-call', 4]]) });
        const rollCall = attentionModel({ ...input, members: input.members.slice(0, 2) }).find(
            (row) => row.id === 'roll-call',
        );
        expect(rollCall).toMatchObject({ group: { rollers: 2, selected: 2 } });
    });

    it('shows the IP of a complication worked on like an obstacle', () => {
        const state = run(start('quiet-night'), result('strongroom-door', 'criticalFailure'));
        const pick = attentionModel(inputOf(state)).find((row) => row.id === 'snapped-pick');
        expect(pick).toMatchObject({ ip: { earned: 0, need: 1 } });
    });

    it('lists orphaned events after them', () => {
        const state = reduce(
            example,
            { members: [], level: 5 },
            logOf(start('quiet-night'), result('gone', 'success')),
        );
        expect(attentionModel(inputOf(state, { members: [] })).at(-1)).toMatchObject({
            kind: 'orphan',
            id: 'e2',
            round: 1,
            missing: 'gone',
            event: { kind: 'result', details: { target: 'gone', degree: 'success' } },
        });
    });
});

describe('triggerChoices and activeTimers', () => {
    it('keeps the complication picked to trigger, or picks the first', () => {
        const state = run(start('quiet-night'));
        expect(triggerChoices(inputOf(state)).find(({ selected }) => selected)?.id).toBe('curious-porter');
        expect(
            triggerChoices(inputOf(state, { triggerChoice: 'roll-call' })).find(({ selected }) => selected)?.id,
        ).toBe('roll-call');
        expect(triggerChoices(inputOf(state, { triggerChoice: 'gone' })).find(({ selected }) => selected)?.id).toBe(
            'curious-porter',
        );
    });

    it('offers every complication to trigger by hand, marking the waiting ones', () => {
        const choices = triggerChoices(inputOf(run(start('quiet-night'), adjustAp('visible', 4))));
        expect(choices.map(({ id, active }) => [id, active])).toEqual([
            ['curious-porter', true],
            ['lamps-relit', false],
            ['roll-call', false],
            ['watch-patrol', false],
            ['snapped-pick', false],
        ]);
    });

    it('lists running timers with their rounds left', () => {
        expect(activeTimers(inputOf(run(start('quiet-night'), adjustAp('visible', 10), endRound())))).toEqual([
            { id: 'watch-sergeant', name: 'The Watch Sergeant Arrives', roundsLeft: 2, startedBy: 'e2' },
            { id: 'ledger-moved', name: 'The Ledger Is Moved', roundsLeft: 3, startedBy: 'e2' },
        ]);
    });
});

describe('the PC picker of a complication', () => {
    it('is left off one with no check that blocks nobody', () => {
        const state = run(start('quiet-night'), adjustAp('visible', 7));
        const lamps = attentionModel(inputOf(state)).find((row) => row.id === 'lamps-relit');
        expect(lamps?.kind === 'complication' && lamps.pcs).toEqual([]);
    });
});

describe('the timers the GM can start by hand', () => {
    it('are the idle ones, the first picked unless the GM chose another', () => {
        expect(idleTimerChoices(inputOf(run(start('quiet-night')))).map(({ id, selected }) => [id, selected])).toEqual([
            ['watch-sergeant', true],
            ['ledger-moved', false],
        ]);
        expect(idleTimerChoices(inputOf(run(start('quiet-night'), adjustAp('visible', 10))))).toEqual([]);
    });
});
