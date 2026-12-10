import { describe, expect, it } from 'vitest';
import { reduce } from '../../../src/rules/reducer';
import { logModel, remindersModel } from '../../../src/ui/gm-view/models/log';
import { objectivesModel } from '../../../src/ui/gm-view/models/objectives';
import { endRound, logOf, result, start, undo } from '../../rules/reducer/helpers';
import { example, inputOf, party, run } from './helpers';

describe('logModel', () => {
    it('lists every event newest first, each with what it changed, ids shown by name', () => {
        const { entries } = logModel(
            inputOf(run(start('quiet-night'), result('night-clerks', 'failure', { pc: 'pc1' }), endRound())),
        );
        expect(entries.map(({ id, kind, round }) => [id, kind, round])).toEqual([
            ['e3', 'endRound', 1],
            ['e2', 'result', 1],
            ['e1', 'start', 1],
        ]);
        expect(entries[1].event).toEqual({
            kind: 'result',
            details: { target: 'The Night Clerks', degree: 'failure', pc: 'PC 1' },
        });
        expect(entries[1].changes).toEqual([{ kind: 'ap', details: { pool: 'visible', amount: 1 } }]);
        expect(entries[0].changes).toEqual([
            { kind: 'ap', details: { pool: 'visible', amount: 1 } },
            { kind: 'round', details: { round: 2 } },
        ]);
    });

    it('names an option by its approach line, within the element that offers it', () => {
        const { entries } = logModel(
            inputOf(run(start('quiet-night'), result('strongroom-door', 'success', { option: 'force-the-hinges' }))),
        );
        expect(entries[0].event.details).toMatchObject({ target: 'The Strongroom Door', option: 'Force the hinges.' });
    });

    it('marks undone and orphaned events, which changed nothing', () => {
        const state = reduce(
            example,
            party,
            undo(logOf(start('quiet-night'), result('night-clerks', 'failure'), result('gone', 'success')), 'e2'),
        );
        const [orphan, undone] = logModel(inputOf(state)).entries;
        expect(orphan).toMatchObject({ orphaned: true, undone: false, changes: [] });
        expect(undone).toMatchObject({ orphaned: false, undone: true, changes: [] });
    });

    it('lists what held when the run opened', () => {
        expect(logModel(inputOf(run())).opening).toContainEqual({
            kind: 'thresholdReached',
            details: { threshold: 'Calm 0' },
        });
    });
});

describe('remindersModel', () => {
    it('lists the reminders of live events, newest first, with their round', () => {
        const state = run(start('quiet-night'), result('coal-chute', 'criticalFailure', { pc: 'pc1' }), endRound());
        expect(remindersModel(inputOf(state))).toEqual([
            {
                text: "-1 circumstance penalty to this character's next check to overcome an obstacle.",
                round: 1,
            },
        ]);
        const undone = reduce(
            example,
            party,
            undo(logOf(start('quiet-night'), result('coal-chute', 'criticalFailure', { pc: 'pc1' })), 'e2'),
        );
        expect(remindersModel(inputOf(undone))).toEqual([]);
    });
});

describe('a result recorded against a lock', () => {
    it('is tagged in the log, and the obstacle it was recorded on has subdued result buttons', () => {
        const state = run(start('quiet-night'), result('counting-floor', 'success'));
        const [entry] = logModel(inputOf(state)).entries;
        expect(entry.recordedWhile).toBe('locked');
        const floor = objectivesModel(inputOf(state))
            .flatMap(({ obstacles }) => obstacles)
            .find(({ id }) => id === 'counting-floor');
        expect(floor?.subdued).toBe(true);
    });
});
