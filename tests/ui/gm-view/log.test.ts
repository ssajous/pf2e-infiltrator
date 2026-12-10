import { describe, expect, it } from 'vitest';
import { reduce } from '../../../src/rules/reducer';
import { logModel, remindersModel } from '../../../src/ui/gm-view/models/log';
import { objectivesModel } from '../../../src/ui/gm-view/models/objectives';
import { readFileSync } from 'node:fs';
import {
    adjustAp,
    complicationDismissed,
    endRound,
    logOf,
    result,
    start,
    timerDismissed,
    timerEffectsApplied,
    timerStart,
    undo,
} from '../../rules/reducer/helpers';
import { language } from '../language-stub';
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

describe('a dismissal or an Apply that the run declines', () => {
    // e2 reaches Roused, which starts both timers; the third End round (e5) fires the Watch Sergeant (3 rounds).
    const fired = [start('quiet-night'), adjustAp('visible', 10), endRound(), endRound(), endRound()] as const;
    const template = readFileSync(new URL('../../../public/templates/gm-view/log.hbs', import.meta.url), 'utf8');

    const lastEntry = (log: ReturnType<typeof logOf>) => logModel(inputOf(reduce(example, party, log))).entries[0];

    it('is marked declined and drawn as having changed nothing, for each of the three', () => {
        const apply = undo(logOf(...fired, timerEffectsApplied('watch-sergeant', 'e2')), 'e5');
        const dismiss = undo(logOf(...fired, timerDismissed('watch-sergeant', 'fired', 'e2')), 'e5');
        // The Curious Porter waits from Uneasy, which e2 reached; the trigger undone, its dismissal finds nothing.
        const porter = undo(logOf(...fired, complicationDismissed('curious-porter', 'e2')), 'e2');
        // Before the undo each of them acted, so the decline comes from the undo alone.
        for (const step of [
            timerEffectsApplied('watch-sergeant', 'e2'),
            timerDismissed('watch-sergeant', 'fired', 'e2'),
            complicationDismissed('curious-porter', 'e2'),
        ]) {
            expect(reduce(example, party, logOf(...fired, step)).log.at(-1)?.declined).toBeUndefined();
        }
        for (const log of [apply, dismiss, porter]) {
            const state = reduce(example, party, log);
            expect(state.log.at(-1)).toMatchObject({ declined: true, changes: [] });
            expect(lastEntry(log)).toMatchObject({ declined: true });
        }
        expect(language.PF2EInfiltrator.GmView.Log.Declined).toBe('Changed nothing');
        expect(template).toMatch(/{{#if declined}}[^]*PF2EInfiltrator\.GmView\.Log\.Declined/);
    });

    it('never clears a later firing: undoing the first dismissal leaves the second declined', () => {
        const log = logOf(
            ...fired,
            timerDismissed('watch-sergeant', 'fired', 'e2'),
            timerStart('watch-sergeant'),
            endRound(),
            endRound(),
            endRound(),
            timerDismissed('watch-sergeant', 'fired', 'e7'),
        );
        expect(reduce(example, party, log).timers['watch-sergeant'].status).toBe('idle');
        const restored = reduce(example, party, undo(log, 'e6'));
        expect(restored.timers['watch-sergeant']).toMatchObject({ status: 'fired', startedBy: 'e2' });
        expect(restored.log.at(-1)).toMatchObject({ declined: true });
    });
});
