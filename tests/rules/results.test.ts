import { describe, expect, it } from 'vitest';
import { checkDesign } from '../../src/rules/checker';
import { runImpact } from '../../src/rules/editing';
import { withGrantSnapshot } from '../../src/rules/grants';
import { shownPreparationResult } from '../../src/rules/player-view';
import { reduce } from '../../src/rules/reducer';
import { resultFor, shownDegree } from '../../src/rules/results';
import { design as designOf, optionInput, twoOptions } from './helpers';
import {
    complicationGroupResolved,
    complicationResolved,
    complicationTriggered,
    logOf,
    opportunityResult,
    partyOf,
    play,
    preparationResult,
    result,
} from './reducer/helpers';

// A rule of this module: a critical degree with no result of its own uses the result of the plain degree beside it.
describe('the result that applies to a degree', () => {
    const results = { success: 'yes', failure: 'no' };

    it('is its own when it has one', () => {
        const all = { ...results, criticalSuccess: 'very', criticalFailure: 'never' };
        expect(
            (['criticalSuccess', 'success', 'failure', 'criticalFailure'] as const).map((d) => resultFor(all, d)),
        ).toEqual(['very', 'yes', 'no', 'never']);
    });

    it('is that of the next less extreme degree for a critical degree that has none', () => {
        expect(resultFor(results, 'criticalSuccess')).toBe('yes');
        expect(resultFor(results, 'criticalFailure')).toBe('no');
    });

    it('is none for a success or a failure that has none, whatever the critical degrees have', () => {
        const extremes = { criticalSuccess: 'very', criticalFailure: 'never' };
        expect(resultFor(extremes, 'success')).toBeUndefined();
        expect(resultFor(extremes, 'failure')).toBeUndefined();
        expect(resultFor({}, 'criticalSuccess')).toBeUndefined();
    });

    it('is an empty result when the author wrote one, so that a critical degree can do nothing', () => {
        expect(resultFor({ success: 'yes', criticalSuccess: '' }, 'criticalSuccess')).toBe('');
    });

    it('gives the degree the players are shown through the same lookup', () => {
        const faked = { failure: { fakeAs: 'success' as const } };
        expect(shownDegree(faked, 'criticalFailure')).toBe('success');
        expect(shownDegree(faked, 'criticalSuccess')).toBe('criticalSuccess');
    });
});

describe('a critical degree with no result of its own, wherever results are read', () => {
    const ap = (amount: number) => ({ kind: 'ap' as const, amount });
    const plan = { name: 'Plan', kind: 'good' as const };
    const design = {
        awareness: { failAt: 30 },
        obstacles: [
            {
                id: 'door',
                name: 'Door',
                scope: 'group' as const,
                ip: 9,
                options: twoOptions(),
                results: { success: { effects: [ap(1)] }, failure: { effects: [ap(4)] } },
            },
        ],
        complications: [
            { id: 'dog', name: 'Dog', options: [optionInput('calm')], results: { failure: { effects: [ap(3)] } } },
        ],
        opportunities: [
            { id: 'crate', name: 'Crate', options: [optionInput('open')], results: { success: { effects: [ap(-1)] } } },
        ],
        preparation: {
            activities: [
                {
                    id: 'scout',
                    name: 'Scout',
                    options: [optionInput('watch')],
                    results: {
                        success: {
                            playerText: 'You have a plan.',
                            effects: [{ kind: 'grantEdgePoint' as const, edgePoint: plan }],
                        },
                        failure: { playerText: 'You have a plan?', fakeAs: 'success' as const },
                    },
                },
                {
                    id: 'rest',
                    name: 'Rest',
                    options: [optionInput('nap')],
                    results: { success: {}, criticalSuccess: {} },
                },
            ],
        },
    };

    it('adds the effects of an obstacle result on top of the core result, which does not change', () => {
        const critical = play(design, [result('door', 'criticalSuccess')]);
        expect(critical.obstacles.door.ip).toBe(2);
        expect(critical.ap.total).toBe(1);
        // A critical failure adds its own 2 AP and the failure result's 4.
        expect(play(design, [result('door', 'criticalFailure')]).ap.total).toBe(6);
    });

    it("applies a complication's failure result to a critical failure, and an opportunity's success result", () => {
        const dog = play(design, [
            complicationTriggered('dog'),
            complicationResolved({ complication: 'dog', degree: 'criticalFailure' }),
        ]);
        expect(dog.ap.total).toBe(3);
        const crate = play(design, [
            result('door', 'failure'),
            opportunityResult({ opportunity: 'crate', degree: 'criticalSuccess' }),
        ]);
        expect(crate.ap.total).toBe(4);
    });

    it('applies to the degree that group scoring gives, which is worked out as before', () => {
        const none = { successes: 'none' as const, degree: 'criticalFailure' as const };
        const scored = {
            ...design,
            complications: [{ ...design.complications[0], rollers: { kind: 'groupScored' as const, rules: [none] } }],
        };
        const state = play(scored, [
            complicationTriggered('dog'),
            complicationGroupResolved({ complication: 'dog', successes: 0, rollers: 4 }),
        ]);
        expect(state.ap.total).toBe(3);
    });

    it('grants the Edge Point of a preparation success on a critical success, and records where it came from', () => {
        const by = (degree: 'criticalSuccess' | 'success') =>
            preparationResult({ activity: 'scout', degree, pc: 'pc1' });
        expect(play(design, [by('criticalSuccess')]).edgePoints.map(({ edgePoint }) => edgePoint.name)).toEqual([
            'Plan',
        ]);
        const [event] = Object.values(logOf(by('criticalSuccess')));
        const recorded = withGrantSnapshot(designOf(design), partyOf(), {}, event);
        expect(recorded.granted?.[0].origin).toEqual({ element: 'scout', list: 'result', grant: 0 });
        expect(reduce(designOf(design), partyOf(), { e1: recorded }).edgePoints).toHaveLength(1);
    });

    // An event has one degree, so its grant is recorded as its result's and not as one degree's list. An author who
    // adds or removes a critical result during a run changes which result fires for the event, and the Edge Point
    // it holds must not change or vanish for that (the invariant in `src/rules/grants.ts`).
    it('keeps the Edge Point of a critical success when a critical result is added or removed during the run', () => {
        const [event] = Object.values(
            logOf(preparationResult({ activity: 'scout', degree: 'criticalSuccess', pc: 'pc1' })),
        );
        const log = { e1: withGrantSnapshot(designOf(design), partyOf(), {}, event) };
        const [scout, rest] = design.preparation.activities;
        const withCritical = (criticalSuccess: object) =>
            designOf({
                ...design,
                preparation: {
                    activities: [{ ...scout, results: { ...scout.results, criticalSuccess } as never }, rest],
                },
            });
        const held = (against: ReturnType<typeof designOf>) =>
            reduce(against, partyOf(), log).edgePoints.map(({ id, edgePoint }) => [id, edgePoint.name]);
        const asRecorded = [['e1-1', 'Plan']];
        expect(held(designOf(design))).toEqual(asRecorded);
        const better = { name: 'Better Plan', kind: 'good' as const };
        expect(held(withCritical({ effects: [{ kind: 'grantEdgePoint', edgePoint: better }] }))).toEqual(asRecorded);
        expect(held(withCritical({ playerText: 'Nothing more.' }))).toEqual(asRecorded);
        // And back again: the recorded log against the first design is where this began.
        expect(runImpact(designOf(design), withCritical({}), log)).toEqual({
            orphaned: [],
            forgottenOptions: [],
            orphanedIfRedone: [],
        });
    });

    it('does nothing more when the author wrote an empty result for the critical degree', () => {
        const emptied = {
            ...design,
            obstacles: [{ ...design.obstacles[0], results: { ...design.obstacles[0].results, criticalSuccess: {} } }],
        };
        expect(play(emptied, [result('door', 'criticalSuccess')]).ap.total).toBe(0);
    });

    it('shows the players the text of the result that applies, with a faked degree resolved the same way', () => {
        const shown = (activity: string, degree: 'criticalSuccess' | 'criticalFailure') =>
            shownPreparationResult(designOf(design), { activity, degree });
        expect(shown('scout', 'criticalSuccess')).toMatchObject({
            degree: 'criticalSuccess',
            playerText: 'You have a plan.',
        });
        // A critical failure uses the failure result, which is faked as a success, and so reads as a success does.
        expect(shown('scout', 'criticalFailure')).toMatchObject({ degree: 'success', playerText: 'You have a plan.' });
        const state = play(design, [preparationResult({ activity: 'scout', degree: 'criticalFailure', pc: 'pc1' })]);
        expect(state.preparation.activities.scout.results[0]).toMatchObject({
            degree: 'criticalFailure',
            shown: 'success',
        });
    });

    it('lets a result be faked as a critical degree that the plain degree has a result for', () => {
        const faked = (fakeAs: 'criticalSuccess' | 'criticalFailure') => ({
            preparation: {
                activities: [
                    {
                        id: 'scout',
                        name: 'Scout',
                        options: [optionInput('watch')],
                        results: { success: {}, failure: { fakeAs } },
                    },
                ],
            },
        });
        expect(checkDesign(designOf(faked('criticalSuccess')))).toEqual([]);
        expect(checkDesign(designOf(faked('criticalFailure')))).toEqual([]);
        const none = {
            preparation: {
                activities: [
                    {
                        ...faked('criticalSuccess').preparation.activities[0],
                        results: { failure: { fakeAs: 'criticalSuccess' as const } },
                    },
                ],
            },
        };
        expect(checkDesign(designOf(none)).map(({ code }) => code)).toEqual(['fakeAsWithoutResult']);
    });
});
