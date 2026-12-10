import { describe, expect, it } from 'vitest';
import { estimateFeasibility } from '../../../src/rules/feasibility';
import {
    boundedInput,
    defaultInputs,
    estimateFor,
    previewParty,
    runInputs,
} from '../../../src/foundry/feasibility-inputs';
import { feasibilityPanelModel } from '../../../src/ui/feasibility/model';
import { edgePointGrant, edgePointSpend, partyOf, start } from '../../rules/reducer/helpers';
import { run } from '../gm-view/helpers';
import { example } from '../gm-view/helpers';

const inputs = (extra = {}) => ({ partySize: 4, level: 1, edgePoints: 0, startOption: '', ...extra });

describe('the feasibility panel inputs', () => {
    it('open on the party, or on a party of 4 at level 1 when there is none', () => {
        expect(defaultInputs(partyOf(5, 3))).toEqual({ partySize: 5, level: 3, edgePoints: 0, startOption: '' });
        expect(defaultInputs(undefined, 'house-on-edge', 2)).toEqual({
            partySize: 4,
            level: 1,
            edgePoints: 2,
            startOption: 'house-on-edge',
        });
    });

    it('keep a typed value within the control, as a whole number', () => {
        expect(boundedInput('partySize', 0)).toBe(1);
        expect(boundedInput('partySize', 6.7)).toBe(6);
        expect(boundedInput('edgePoints', Number.NaN)).toBe(0);
        expect(boundedInput('level', 99)).toBe(25);
    });

    it('preview a party of the size and level chosen', () => {
        const party = previewParty({ partySize: 6, level: 4 });
        expect(party.level).toBe(4);
        expect(party.members).toHaveLength(6);
    });
});

describe('feasibilityPanelModel', () => {
    it('carries the estimate the API gives for the same inputs, unrounded', () => {
        const chosen = inputs({ partySize: 5, level: 2, edgePoints: 2, startOption: 'house-on-edge' });
        const panel = feasibilityPanelModel(example, chosen, true);
        expect(panel.estimate).toEqual(
            estimateFeasibility(example, previewParty(chosen), { startOption: 'house-on-edge', edgePoints: 2 }),
        );
        expect(panel.checks).toBe(Math.round(panel.estimate.checks * 10) / 10);
        expect(panel.ap.at(-1)).toEqual({ source: 'total', value: Math.round(panel.estimate.ap.total * 10) / 10 });
    });

    it('moves with the party size', () => {
        const four = feasibilityPanelModel(example, inputs(), true);
        const six = feasibilityPanelModel(example, inputs({ partySize: 6 }), true);
        expect(six.estimate.checks).toBeGreaterThan(four.estimate.checks);
    });

    it('shows one finish without Edge Points, and both with some', () => {
        expect(feasibilityPanelModel(example, inputs(), true).finishes.map(({ edgePoints }) => edgePoints)).toEqual([
            0,
        ]);
        const two = feasibilityPanelModel(example, inputs({ edgePoints: 2 }), true);
        expect(two.finishes.map(({ edgePoints }) => edgePoints)).toEqual([0, 2]);
        expect(two.finishes[1].expectedAp).toBeLessThan(two.finishes[0].expectedAp);
    });

    it('names bands, objectives and obstacles, and marks a skipped objective', () => {
        const panel = feasibilityPanelModel(example, inputs({ startOption: 'house-on-edge' }), true);
        const bandNames = example.awareness.bands.map(({ name }) => name);
        expect(panel.finishes[0].thresholds.every(({ band }) => bandNames.includes(band))).toBe(true);
        expect(panel.objectives.map(({ name }) => name)).toEqual(example.objectives.map(({ name }) => name));
        const start = example.startOptions.find(({ id }) => id === 'house-on-edge');
        const skipped = panel.objectives.filter(({ skipped }) => skipped).length;
        expect(skipped).toBe(start?.skipObjectives.length ?? 0);
        expect(panel.startOptions.find(({ selected }) => selected)?.id).toBe('house-on-edge');
    });

    it('says when no AP is expected rather than dividing by 0, and when there is no party', () => {
        const calm = { ...example, clock: { ...example.clock, enabled: false }, objectives: [], complications: [] };
        const panel = feasibilityPanelModel(calm, inputs(), false);
        expect(panel.noParty).toBe(true);
        expect(panel.finishes[0].expectedAp).toBe(0);
        expect(panel.finishes[0].failAt.ratio).toBeNull();
        expect(panel.finishes[0].thresholds.every(({ ratio }) => ratio === null)).toBe(true);
    });

    it('lists the guide figures, its own rules and what it leaves out, all from the estimate', () => {
        const panel = feasibilityPanelModel(example, inputs(), true);
        const { assumptions } = estimateFor(example, inputs());
        expect(panel.guide.levelDc).toBe(assumptions.levelDc);
        expect(panel.ownRules).toEqual([...assumptions.ownRules]);
        expect(panel.notModelled).toEqual([...assumptions.notModelled]);
    });
});

describe('runInputs', () => {
    const grant = (id: string) => {
        const { id: libraryId, ...edgePoint } = example.edgeLibrary.find((entry) => entry.id === id)!;
        return edgePointGrant(edgePoint, libraryId);
    };

    it("opens on the run's party, its start option, and the unspent Edge Points that would erase a failure", () => {
        // A good and a leaky one count; a dud and a cursed one erase no failure; a spent one is gone.
        const state = run(
            start('house-on-edge'),
            grant('dock-pass'),
            grant('chatty-contact'),
            grant('worthless-pass'),
            grant('false-floor-plan'),
            grant('forged-manifest'),
            edgePointSpend('e6'),
        );
        expect(runInputs(partyOf(5, 3), state)).toEqual({
            partySize: 5,
            level: 3,
            edgePoints: 2,
            startOption: 'house-on-edge',
        });
        expect(runInputs(undefined, run(start('quiet-night')))).toMatchObject({
            partySize: 4,
            level: 1,
            edgePoints: 0,
        });
    });
});
