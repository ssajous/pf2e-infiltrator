import { describe, expect, it } from 'vitest';
import { objectiveHiddenEvent } from '../../../src/rules/events';
import { reduce } from '../../../src/rules/reducer';
import { design } from '../helpers';
import { type Step, logOf, partyOf, play, undo } from './helpers';

const hide =
    (objective: string, hidden: boolean): Step =>
    (stamp) =>
        objectiveHiddenEvent(stamp, objective, hidden);

const parts = {
    objectives: [
        { id: 'secret', name: 'The secret way', hidden: true, obstacles: [] },
        { id: 'open', name: 'The front door', obstacles: [] },
    ],
};

describe('objectiveHidden', () => {
    it('starts from the design', () => {
        const { objectives } = play(parts, []);
        expect([objectives.secret.hidden, objectives.open.hidden]).toEqual([true, false]);
    });

    it('lets the GM show a hidden objective and hide it again, noting each change', () => {
        const state = play(parts, [hide('secret', false), hide('open', true), hide('secret', true)]);
        expect([state.objectives.secret.hidden, state.objectives.open.hidden]).toEqual([true, true]);
        expect(state.log.map(({ changes }) => changes)).toEqual([
            [{ kind: 'objectiveHidden', objective: 'secret', hidden: false }],
            [{ kind: 'objectiveHidden', objective: 'open', hidden: true }],
            [{ kind: 'objectiveHidden', objective: 'secret', hidden: true }],
        ]);
    });

    it('changes nothing when the objective already is as asked', () => {
        const state = play(parts, [hide('secret', true)]);
        expect(state.log[0].changes).toEqual([]);
    });

    it('is taken back by undo', () => {
        const state = reduce(design(parts), partyOf(), undo(logOf(hide('secret', false)), 'e1'));
        expect(state.objectives.secret.hidden).toBe(true);
    });

    it('is an orphan when the objective is gone', () => {
        const state = play(parts, [hide('gone', false)]);
        expect(state.orphans.map(({ missing }) => missing)).toEqual([{ expected: ['objective'], id: 'gone' }]);
    });
});
