import { describe, expect, it } from 'vitest';
import { preparationModel } from '../../../src/ui/gm-view/models/preparation';
import { extraDay, preparationResult, start } from '../../rules/reducer/helpers';
import { inputOf, run } from './helpers';

const activity = (model: ReturnType<typeof preparationModel>, id: string) =>
    model.activities.find((row) => row.id === id)!;

describe('preparationModel', () => {
    it('lists the activities with availability, attempts, options with DCs and the limits', () => {
        const model = preparationModel(inputOf(run()));
        expect(model).toMatchObject({
            locked: false,
            days: 1,
            limits: { perPc: 1, perParty: 5 },
            attempts: 0,
            attemptsLeft: 5,
        });
        expect(activity(model, 'gain-contact')).toMatchObject({
            available: true,
            attempts: 0,
            maxAttempts: 2,
            secret: false,
        });
        expect(activity(model, 'bribe-contact')).toMatchObject({
            available: false,
            unavailable: 'requirements',
            secret: true,
        });
        expect(activity(model, 'gain-contact').options.length).toBeGreaterThan(0);
        expect(model.pcs.map(({ attempts, attemptsLeft }) => [attempts, attemptsLeft])).toEqual([
            [0, 1],
            [0, 1],
            [0, 1],
            [0, 1],
        ]);
    });

    it('shows each result with its true and its shown degree, and unlocks what a success requires', () => {
        const state = run(
            preparationResult({ activity: 'gain-contact', degree: 'success', pc: 'pc1' }),
            preparationResult({ activity: 'bribe-contact', degree: 'failure', pc: 'pc2' }),
        );
        const model = preparationModel(inputOf(state));
        expect(activity(model, 'bribe-contact').results).toEqual([
            { pcName: 'PC 2', degree: 'failure', shown: 'success', faked: true },
        ]);
        expect(activity(model, 'gain-contact').results.map(({ pcName }) => pcName)).toEqual(['PC 1']);
        expect(model.pcs[0]).toMatchObject({ attempts: 1, attemptsLeft: 0 });
    });

    it('takes an extra day, and locks once the infiltration starts', () => {
        const model = preparationModel(inputOf(run(extraDay('second-day'), start('quiet-night'))));
        expect(model).toMatchObject({ locked: true, days: 2, partyLimit: 10 });
        expect(model.extraDays[0]).toMatchObject({ id: 'second-day', taken: true });
    });

    it('needs a PC picked before a result can be given', () => {
        expect(activity(preparationModel(inputOf(run())), 'gossip').needsPc).toBe(true);
        const picked = preparationModel(inputOf(run(), { pickedPcs: new Map([['gossip', 'pc3']]) }));
        expect(activity(picked, 'gossip').needsPc).toBe(false);
        const gone = preparationModel(inputOf(run(), { pickedPcs: new Map([['gossip', 'stranger']]) }));
        expect(activity(gone, 'gossip').needsPc).toBe(true);
    });

    it('marks the PC picked on an activity', () => {
        const model = preparationModel(inputOf(run(), { pickedPcs: new Map([['gossip', 'pc3']]) }));
        expect(activity(model, 'gossip').pcs.find(({ picked }) => picked)?.id).toBe('pc3');
    });
});
