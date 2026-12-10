import { describe, expect, it } from 'vitest';
import { reduce } from '../../../src/rules/reducer';
import { logModel } from '../../../src/ui/gm-view/models/log';
import { nameLookup } from '../../../src/ui/gm-view/models/names';
import { appliedResultTexts, authoredResults, resultTips } from '../../../src/ui/gm-view/models/results';
import {
    adjustAp,
    complicationGroupResolved,
    complicationResolved,
    logOf,
    start,
    undo,
} from '../../rules/reducer/helpers';
import { example, inputOf, party, run } from './helpers';

const porter = example.complications.find(({ id }) => id === 'curious-porter')!;
const lamps = example.complications.find(({ id }) => id === 'lamps-relit')!;

describe('what each authored result says, for the GM', () => {
    it('lists each authored degree in order with its texts and worded effects, then the automatic result', () => {
        const name = nameLookup(inputOf(run(start('quiet-night'))));
        expect(authoredResults(porter, name).map(({ degree, gmText }) => [degree, gmText])).toEqual([
            ['success', 'The porter shrugs and moves on.'],
            ['failure', 'The porter mentions it to the next person he meets.'],
            ['criticalFailure', 'The porter goes straight to the steward.'],
        ]);
        expect(authoredResults(porter, name)[1].effects).toEqual([
            { kind: 'ap', details: { amount: 1, pool: 'visible' } },
        ]);
        const [automatic] = authoredResults(lamps, name);
        expect(automatic).toMatchObject({ gmText: 'Hiding is harder for a while.' });
        expect(automatic).not.toHaveProperty('degree');
    });

    it('tips each degree button with what pressing it applies, a critical success taking the success result', () => {
        const name = nameLookup(inputOf(run(start('quiet-night'))));
        const tips = resultTips(porter, name);
        expect(Object.entries(tips).map(([degree, line]) => [degree, line?.gmText])).toEqual([
            ['criticalSuccess', 'The porter shrugs and moves on.'],
            ['success', 'The porter shrugs and moves on.'],
            ['failure', 'The porter mentions it to the next person he meets.'],
            ['criticalFailure', 'The porter goes straight to the steward.'],
        ]);
        expect(tips.failure?.effects).toEqual([{ kind: 'ap', details: { amount: 1, pool: 'visible' } }]);
    });
});

describe('the texts of the result a log entry applied', () => {
    const at = (...steps: Parameters<typeof logOf>) => reduce(example, party, logOf(...steps));

    it('are the degree result, the automatic result, or the group degree result', () => {
        const porterResolved = at(
            start('quiet-night'),
            adjustAp('visible', 4),
            complicationResolved({ complication: 'curious-porter', degree: 'criticalSuccess', pc: 'pc1' }),
        );
        expect(appliedResultTexts(example, porterResolved.log.at(-1)!)).toEqual({
            gmText: 'The porter shrugs and moves on.',
            playerText: '',
        });
        const lampsResolved = at(start('quiet-night'), complicationResolved({ complication: 'lamps-relit' }));
        expect(appliedResultTexts(example, lampsResolved.log.at(-1)!)?.gmText).toBe('Hiding is harder for a while.');
        const counted = at(
            start('quiet-night'),
            adjustAp('visible', 10),
            complicationGroupResolved({ complication: 'roll-call', successes: 2, rollers: 4 }),
        );
        expect(appliedResultTexts(example, counted.log.at(-1)!)?.gmText).toBe(
            'The count is short and the search tightens.',
        );
    });

    it('are left off an entry that did nothing, and shown on the log row', () => {
        const log = logOf(start('quiet-night'), complicationResolved({ complication: 'lamps-relit' }));
        const undone = reduce(example, party, undo(log, 'e2'));
        expect(appliedResultTexts(example, undone.log.at(-1)!)).toBeUndefined();
        const [row] = logModel(inputOf(reduce(example, party, log))).entries;
        expect(row.result?.gmText).toBe('Hiding is harder for a while.');
    });
});
