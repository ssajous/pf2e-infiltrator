import { describe, expect, it } from 'vitest';
import { opportunitiesModel } from '../../../src/ui/gm-view/models/opportunities';
import { apReason, opportunityResult, start } from '../../rules/reducer/helpers';
import { inputOf, run } from './helpers';

const rowOf = (state: ReturnType<typeof run>, id: string) =>
    opportunitiesModel(inputOf(state)).find((row) => row.id === id);

describe('opportunitiesModel', () => {
    it('lists each opportunity with its availability, its options with DCs, and how often it was used', () => {
        expect(rowOf(run(start('quiet-night')), 'listen-at-the-stair')).toMatchObject({
            availability: 'untilSuccess',
            available: true,
            timesUsed: 0,
            succeeded: false,
            automatic: false,
        });
        expect(rowOf(run(start('quiet-night')), 'listen-at-the-stair')?.options.length).toBe(2);
    });

    it('says why one is unavailable, and when it comes back', () => {
        const noFight = run(start('quiet-night'));
        expect(rowOf(noFight, 'hide-the-evidence')).toMatchObject({ available: false, unavailable: 'noFight' });
        const afterFight = run(start('quiet-night'), apReason('fight'));
        expect(rowOf(afterFight, 'hide-the-evidence')).toMatchObject({ available: true });
        const used = run(
            start('quiet-night'),
            apReason('fight'),
            opportunityResult({ opportunity: 'hide-the-evidence', degree: 'success' }),
        );
        expect(rowOf(used, 'hide-the-evidence')).toMatchObject({
            available: false,
            unavailable: 'noFight',
            timesUsed: 1,
        });
        const succeeded = run(
            start('quiet-night'),
            opportunityResult({ opportunity: 'listen-at-the-stair', degree: 'success' }),
        );
        expect(rowOf(succeeded, 'listen-at-the-stair')).toMatchObject({ available: false, unavailable: 'succeeded' });
    });

    it('carries the requirement text', () => {
        expect(rowOf(run(start('quiet-night')), 'last-gasp-distraction')?.requirementText).toBe(
            'The party has no unspent Edge Points.',
        );
    });
});
