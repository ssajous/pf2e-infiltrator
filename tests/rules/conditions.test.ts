import { describe, expect, it } from 'vitest';
import { type ConditionFacts, conditionParts, evaluateCondition } from '../../src/rules/conditions';
import type { Condition } from '../../src/rules/schema/conditions';
import { facts } from './helpers';

const only =
    (expected: string) =>
    (id: string): boolean =>
        id === expected;

describe('evaluateCondition', () => {
    it.each<[string, Condition, ConditionFacts, boolean]>([
        ['a set flag', { kind: 'flag', flag: 'warned', value: true }, facts({ flagValue: only('warned') }), true],
        ['an unset flag', { kind: 'flag', flag: 'warned', value: true }, facts(), false],
        ['a flag expected to be unset', { kind: 'flag', flag: 'warned', value: false }, facts(), true],
        [
            'a flag expected to be unset that is set',
            { kind: 'flag', flag: 'warned', value: false },
            facts({ flagValue: only('warned') }),
            false,
        ],
        [
            'an obstacle overcome',
            { kind: 'obstacleOvercome', obstacle: 'gate' },
            facts({ obstacleOvercome: only('gate') }),
            true,
        ],
        [
            'another obstacle overcome',
            { kind: 'obstacleOvercome', obstacle: 'gate' },
            facts({ obstacleOvercome: only('wall') }),
            false,
        ],
        [
            'an objective complete',
            { kind: 'objectiveComplete', objective: 'in' },
            facts({ objectiveComplete: only('in') }),
            true,
        ],
        ['an objective not complete', { kind: 'objectiveComplete', objective: 'in' }, facts(), false],
        [
            'a success on an obstacle',
            { kind: 'successOnObstacle', obstacle: 'gate' },
            facts({ successOnObstacle: only('gate') }),
            true,
        ],
        ['no success on an obstacle', { kind: 'successOnObstacle', obstacle: 'gate' }, facts(), false],
        [
            'a success on a named option',
            { kind: 'successOnOption', element: 'gate', option: 'force' },
            facts({ successOnOption: (element, option) => element === 'gate' && option === 'force' }),
            true,
        ],
        [
            'a success on another option of the same element',
            { kind: 'successOnOption', element: 'gate', option: 'force' },
            facts({ successOnOption: (element, option) => element === 'gate' && option === 'pick' }),
            false,
        ],
        ['total AP at the number', { kind: 'apAtLeast', ap: 5 }, facts({ totalAp: 5 }), true],
        ['total AP under the number', { kind: 'apAtLeast', ap: 5 }, facts({ totalAp: 4 }), false],
        ['total AP below the number', { kind: 'apBelow', ap: 5 }, facts({ totalAp: 4 }), true],
        ['total AP not below the number', { kind: 'apBelow', ap: 5 }, facts({ totalAp: 5 }), false],
        ['a band reached', { kind: 'bandReached', band: 'roused' }, facts({ bandReached: only('roused') }), true],
        ['a band not reached', { kind: 'bandReached', band: 'roused' }, facts({ bandReached: only('uneasy') }), false],
        [
            'a threshold reached',
            { kind: 'thresholdReached', threshold: 'roused-2' },
            facts({ thresholdReached: only('roused-2') }),
            true,
        ],
        ['a threshold not reached', { kind: 'thresholdReached', threshold: 'roused-2' }, facts(), false],
        [
            'an activity that succeeded',
            { kind: 'activitySucceeded', activity: 'gain-contact' },
            facts({ activitySucceeded: only('gain-contact') }),
            true,
        ],
        ['an activity that did not', { kind: 'activitySucceeded', activity: 'gain-contact' }, facts(), false],
        ['the round at the number', { kind: 'roundAtLeast', round: 3 }, facts({ round: 3 }), true],
        ['the round before the number', { kind: 'roundAtLeast', round: 3 }, facts({ round: 2 }), false],
        ['no unspent Edge Points', { kind: 'unspentEdgePoints', equals: 0 }, facts(), true],
        ['some unspent Edge Points', { kind: 'unspentEdgePoints', equals: 0 }, facts({ unspentEdgePoints: 2 }), false],
    ])('%s', (_label, condition, known, expected) => {
        expect(evaluateCondition(condition, known)).toBe(expected);
    });

    const yes: Condition = { kind: 'apAtLeast', ap: 0 };
    const no: Condition = { kind: 'apAtLeast', ap: 99 };

    it.each<[string, Condition, boolean]>([
        ['all of true conditions', { kind: 'all', conditions: [yes, yes] }, true],
        ['all with one false', { kind: 'all', conditions: [yes, no] }, false],
        ['all of nothing', { kind: 'all', conditions: [] }, true],
        ['any with one true', { kind: 'any', conditions: [no, yes] }, true],
        ['any of false conditions', { kind: 'any', conditions: [no, no] }, false],
        ['any of nothing', { kind: 'any', conditions: [] }, false],
        ['not a false condition', { kind: 'not', condition: no }, true],
        ['not a true condition', { kind: 'not', condition: yes }, false],
        [
            'combinators inside each other',
            { kind: 'all', conditions: [{ kind: 'any', conditions: [no, { kind: 'not', condition: no }] }, yes] },
            true,
        ],
    ])('%s', (_label, condition, expected) => {
        expect(evaluateCondition(condition, facts())).toBe(expected);
    });
});

describe('conditionParts', () => {
    it('is the condition alone when nothing is nested in it', () => {
        const flag: Condition = { kind: 'flag', flag: 'warned', value: true };
        expect(conditionParts(flag)).toEqual([flag]);
    });

    it('lists every condition nested inside combinators, outermost first', () => {
        const flag: Condition = { kind: 'flag', flag: 'warned', value: true };
        const round: Condition = { kind: 'roundAtLeast', round: 3 };
        const not: Condition = { kind: 'not', condition: round };
        const any: Condition = { kind: 'any', conditions: [not] };
        const all: Condition = { kind: 'all', conditions: [flag, any] };
        expect(conditionParts(all)).toEqual([all, flag, any, not, round]);
    });
});
