import { describe, expect, it } from 'vitest';
import { checkDesign } from '../../../src/rules/checker';
import { design, optionInput, twoOptions } from '../helpers';

type Parts = NonNullable<Parameters<typeof design>[0]>;

const band = (id: string, thresholds: { id: string; from: number; dcIncrease?: number }[]) => ({
    id,
    name: id,
    thresholds,
});
const bands = (...list: ReturnType<typeof band>[]): Parts => ({ awareness: { failAt: 99, bands: list } });
const obstacle = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    name: id,
    scope: 'group' as const,
    ip: 2,
    options: twoOptions(),
    ...extra,
});
// A complication and an opportunity that resolve without a check, so that tests about other things stay quiet.
const dog = { id: 'dog', name: 'Dog', automaticResult: {} };
const keys = { id: 'keys', name: 'Keys', automaticResult: {} };
const warningsOf = (parts: Parts) => checkDesign(design(parts));

describe('checkDesign on a sound design', () => {
    it('has nothing to say about the smallest design', () => {
        expect(warningsOf({})).toEqual([]);
    });

    it('has nothing to say when every id is found and the numbers line up', () => {
        const warnings = warningsOf({
            flags: [{ id: 'warned', label: 'Warned' }],
            startOptions: [{ id: 'loud', label: 'Loud', setFlags: [{ flag: 'warned' }], skipObjectives: ['out'] }],
            awareness: {
                failAt: 12,
                bands: [
                    band('calm', [{ id: 'calm-0', from: 0 }]),
                    band('roused', [{ id: 'roused-1', from: 6, dcIncrease: 1 }]),
                ],
                reasons: [{ id: 'fight', label: 'Fight', effects: [{ kind: 'jumpToBand', band: 'roused' }] }],
            },
            objectives: [
                {
                    id: 'in',
                    name: 'In',
                    obstacles: ['gate'],
                    completion: { kind: 'ipTarget', target: 2, required: ['gate'] },
                },
                { id: 'out', name: 'Out', obstacles: [], autoComplete: { kind: 'bandReached', band: 'roused' } },
            ],
            obstacles: [
                obstacle('gate', {
                    requirements: { condition: { kind: 'flag', flag: 'warned', value: false } },
                    options: [
                        optionInput('pick', {
                            dcOverrides: [
                                {
                                    when: { kind: 'successOnObstacle', obstacle: 'gate' },
                                    dc: { kind: 'level', adjustment: 'easy' },
                                },
                            ],
                        }),
                        optionInput('force', { onSuccess: [{ kind: 'ap', amount: 1 }] }),
                    ],
                }),
            ],
            complications: [{ ...dog, triggers: [{ kind: 'criticalFailure', obstacle: 'gate' }] }],
            timers: [{ id: 'bell', name: 'Bell', rounds: 2, startsWhen: { threshold: 'roused-1' } }],
            edgeLibrary: [
                { id: 'seal', name: 'Seal', restriction: { text: 'Paperwork only', targets: ['gate', 'dog'] } },
            ],
        });
        expect(warnings).toEqual([]);
    });
});

describe('checkDesign on thresholds', () => {
    it('warns when the first threshold starts above 0', () => {
        expect(warningsOf(bands(band('calm', [{ id: 'calm-1', from: 2 }])))).toEqual([
            { code: 'thresholdsStartAboveZero', elementId: 'calm-1', data: { from: 2 } },
        ]);
    });

    it('warns when a threshold does not start above the one before it, inside a band or across bands', () => {
        const warnings = warningsOf(
            bands(
                band('calm', [
                    { id: 'calm-0', from: 0 },
                    { id: 'calm-1', from: 5 },
                    { id: 'calm-2', from: 5 },
                ]),
                band('roused', [{ id: 'roused-1', from: 3 }]),
            ),
        );
        expect(warnings).toEqual([
            {
                code: 'thresholdOutOfOrder',
                elementId: 'calm-2',
                data: { from: 5, previous: 'calm-1', previousFrom: 5 },
            },
            {
                code: 'thresholdOutOfOrder',
                elementId: 'roused-1',
                data: { from: 3, previous: 'calm-2', previousFrom: 5 },
            },
        ]);
    });

    it('warns about a band with no threshold', () => {
        expect(warningsOf(bands(band('calm', [{ id: 'calm-0', from: 0 }]), band('empty', [])))).toEqual([
            { code: 'bandWithoutThreshold', elementId: 'empty', data: {} },
        ]);
    });

    it('warns when the DC increase drops at a later threshold', () => {
        const warnings = warningsOf(
            bands(
                band('calm', [{ id: 'calm-0', from: 0 }]),
                band('roused', [
                    { id: 'roused-1', from: 5, dcIncrease: 2 },
                    { id: 'roused-2', from: 8 },
                    { id: 'roused-3', from: 11, dcIncrease: 1 },
                ]),
            ),
        );
        expect(warnings).toEqual([
            { code: 'dcIncreaseDrops', elementId: 'roused-3', data: { dcIncrease: 1, previous: 2 } },
        ]);
    });

    it.each([8, 7])('warns when the infiltration fails at %i, at or below the last threshold at 8', (failAt) => {
        const awareness = {
            failAt,
            bands: [
                band('calm', [
                    { id: 'calm-0', from: 0 },
                    { id: 'calm-1', from: 8 },
                ]),
            ],
        };
        expect(warningsOf({ awareness })).toEqual([
            { code: 'failAtNotAboveLastThreshold', elementId: 'calm-1', data: { failAt, from: 8 } },
        ]);
    });

    it('accepts a failure threshold just above the last threshold', () => {
        const awareness = {
            failAt: 9,
            bands: [
                band('calm', [
                    { id: 'calm-0', from: 0 },
                    { id: 'calm-1', from: 8 },
                ]),
            ],
        };
        expect(warningsOf({ awareness })).toEqual([]);
    });
});

describe('checkDesign on ids', () => {
    it('warns about an id used twice, even by elements of different kinds', () => {
        const warnings = warningsOf({
            flags: [{ id: 'gate', label: 'Gate' }],
            obstacles: [obstacle('gate'), obstacle('wall'), obstacle('wall'), obstacle('wall')],
        });
        expect(warnings).toEqual([
            { code: 'duplicateId', elementId: 'gate', data: { count: 2 } },
            { code: 'duplicateId', elementId: 'wall', data: { count: 3 } },
        ]);
    });

    it('warns about an option id used twice in one element, but not across elements', () => {
        const warnings = warningsOf({
            obstacles: [
                obstacle('gate', { options: [optionInput('sneak'), optionInput('sneak')] }),
                obstacle('wall', { options: [optionInput('sneak'), optionInput('climb')] }),
            ],
        });
        expect(warnings).toEqual([
            { code: 'duplicateOptionId', elementId: 'gate', data: { option: 'sneak', count: 2 } },
        ]);
    });

    const missing = (kind: string, id = 'nowhere') => ({ expected: [kind], id });
    const gated = (condition: Record<string, unknown>) => obstacle('gate', { closedWhen: condition });
    const reason = (effect: Record<string, unknown>) => ({
        failAt: 99,
        reasons: [{ id: 'noise', label: 'Noise', effects: [effect as never] }],
    });

    it.each<[string, Parts, string, object]>([
        ['a flag condition', { obstacles: [gated({ kind: 'flag', flag: 'nowhere' })] }, 'gate', missing('flag')],
        [
            'an obstacle overcome condition',
            { obstacles: [gated({ kind: 'obstacleOvercome', obstacle: 'nowhere' })] },
            'gate',
            missing('obstacle'),
        ],
        [
            'an objective complete condition',
            { obstacles: [gated({ kind: 'objectiveComplete', objective: 'nowhere' })] },
            'gate',
            missing('objective'),
        ],
        [
            'a success on obstacle condition',
            { obstacles: [gated({ kind: 'successOnObstacle', obstacle: 'nowhere' })] },
            'gate',
            missing('obstacle'),
        ],
        [
            'a band reached condition',
            { obstacles: [gated({ kind: 'bandReached', band: 'nowhere' })] },
            'gate',
            missing('band'),
        ],
        [
            'a threshold reached condition',
            { obstacles: [gated({ kind: 'thresholdReached', threshold: 'nowhere' })] },
            'gate',
            missing('threshold'),
        ],
        [
            'an activity succeeded condition',
            { obstacles: [gated({ kind: 'activitySucceeded', activity: 'nowhere' })] },
            'gate',
            missing('activity'),
        ],
        [
            'a condition nested in combinators',
            {
                obstacles: [
                    gated({
                        kind: 'all',
                        conditions: [
                            {
                                kind: 'any',
                                conditions: [{ kind: 'not', condition: { kind: 'flag', flag: 'nowhere' } }],
                            },
                        ],
                    }),
                ],
            },
            'gate',
            missing('flag'),
        ],
        ['a jump effect', { awareness: reason({ kind: 'jumpToBand', band: 'nowhere' }) }, 'noise', missing('band')],
        [
            'an IP effect',
            { awareness: reason({ kind: 'ip', obstacle: 'nowhere', amount: 1 }) },
            'noise',
            missing('obstacle'),
        ],
        [
            'an Edge Point grant',
            { awareness: reason({ kind: 'grantEdgePoint', edgePoint: 'nowhere' }) },
            'noise',
            missing('edgePoint'),
        ],
        [
            'the restriction of an Edge Point written in place',
            {
                awareness: reason({
                    kind: 'grantEdgePoint',
                    edgePoint: { name: 'Pass', restriction: { text: 'One door', targets: ['nowhere'] } },
                }),
            },
            'noise',
            { expected: ['obstacle', 'complication'], id: 'nowhere' },
        ],
        [
            'a timer start effect',
            { awareness: reason({ kind: 'startTimer', timer: 'nowhere' }) },
            'noise',
            missing('timer'),
        ],
        [
            'a complication trigger effect',
            { awareness: reason({ kind: 'triggerComplication', complication: 'nowhere' }) },
            'noise',
            missing('complication'),
        ],
        ['a flag effect', { awareness: reason({ kind: 'setFlag', flag: 'nowhere' }) }, 'noise', missing('flag')],
        [
            'a flag a start option sets',
            { startOptions: [{ id: 'loud', label: 'Loud', setFlags: [{ flag: 'nowhere' }] }] },
            'loud',
            missing('flag'),
        ],
        [
            'an objective a start option skips',
            { startOptions: [{ id: 'loud', label: 'Loud', skipObjectives: ['nowhere'] }] },
            'loud',
            missing('objective'),
        ],
        [
            'an obstacle of an objective',
            { objectives: [{ id: 'in', name: 'In', obstacles: ['nowhere'] }] },
            'in',
            missing('obstacle'),
        ],
        [
            'a required obstacle of an objective',
            {
                objectives: [
                    {
                        id: 'in',
                        name: 'In',
                        obstacles: [],
                        completion: { kind: 'ipTarget', target: 0, required: ['nowhere'] },
                    },
                ],
            },
            'in',
            missing('obstacle'),
        ],
        [
            'an objective that completes by a condition',
            { objectives: [{ id: 'in', name: 'In', obstacles: [], autoComplete: { kind: 'flag', flag: 'nowhere' } }] },
            'in',
            missing('flag'),
        ],
        [
            'an obstacle requirement',
            { obstacles: [obstacle('gate', { requirements: { condition: { kind: 'flag', flag: 'nowhere' } } })] },
            'gate',
            missing('flag'),
        ],
        [
            'an obstacle that completes by a condition',
            { obstacles: [obstacle('gate', { autoComplete: { when: { kind: 'flag', flag: 'nowhere' } } })] },
            'gate',
            missing('flag'),
        ],
        [
            'the effects of an obstacle that completes by a condition',
            {
                obstacles: [
                    obstacle('gate', {
                        autoComplete: {
                            when: { kind: 'apAtLeast', ap: 1 },
                            effects: [{ kind: 'jumpToBand', band: 'nowhere' }],
                        },
                    }),
                ],
            },
            'gate',
            missing('band'),
        ],
        [
            'an obstacle result',
            {
                obstacles: [
                    obstacle('gate', {
                        results: {
                            criticalFailure: { effects: [{ kind: 'triggerComplication', complication: 'nowhere' }] },
                        },
                    }),
                ],
            },
            'gate',
            missing('complication'),
        ],
        [
            'an option that closes',
            {
                obstacles: [
                    obstacle('gate', {
                        options: [
                            optionInput('a', { closedWhen: { kind: 'bandReached', band: 'nowhere' } }),
                            optionInput('b'),
                        ],
                    }),
                ],
            },
            'gate',
            missing('band'),
        ],
        [
            'a DC override',
            {
                obstacles: [
                    obstacle('gate', {
                        options: [
                            optionInput('a', {
                                dcOverrides: [
                                    { when: { kind: 'flag', flag: 'nowhere' }, dc: { kind: 'fixed', value: 10 } },
                                ],
                            }),
                            optionInput('b'),
                        ],
                    }),
                ],
            },
            'gate',
            missing('flag'),
        ],
        [
            'the effects of an option',
            {
                obstacles: [
                    obstacle('gate', {
                        options: [
                            optionInput('a', { onSuccess: [{ kind: 'startTimer', timer: 'nowhere' }] }),
                            optionInput('b'),
                        ],
                    }),
                ],
            },
            'gate',
            missing('timer'),
        ],
        [
            'a threshold trigger',
            {
                complications: [{ ...dog, triggers: [{ kind: 'thresholdFirstReached', threshold: 'nowhere' }] }],
            },
            'dog',
            missing('threshold'),
        ],
        [
            'an every-time threshold trigger',
            {
                complications: [{ ...dog, triggers: [{ kind: 'thresholdEveryTime', threshold: 'nowhere' }] }],
            },
            'dog',
            missing('threshold'),
        ],
        [
            'a critical failure trigger',
            {
                complications: [{ ...dog, triggers: [{ kind: 'criticalFailure', obstacle: 'nowhere' }] }],
            },
            'dog',
            missing('obstacle'),
        ],
        [
            'the condition on a trigger',
            { complications: [{ ...dog, onlyIf: { kind: 'flag', flag: 'nowhere' } }] },
            'dog',
            missing('flag'),
        ],
        [
            'an automatic result',
            {
                complications: [{ ...dog, automaticResult: { effects: [{ kind: 'setFlag', flag: 'nowhere' }] } }],
            },
            'dog',
            missing('flag'),
        ],
        [
            'an opportunity requirement',
            {
                opportunities: [{ ...keys, requirements: { condition: { kind: 'flag', flag: 'nowhere' } } }],
            },
            'keys',
            missing('flag'),
        ],
        [
            'an opportunity result',
            {
                opportunities: [
                    {
                        ...keys,
                        results: { success: { effects: [{ kind: 'setFlag', flag: 'nowhere' }] } },
                    },
                ],
            },
            'keys',
            missing('flag'),
        ],
        [
            'the effects of a timer',
            {
                timers: [
                    {
                        id: 'bell',
                        name: 'Bell',
                        rounds: 2,
                        effects: [{ kind: 'triggerComplication', complication: 'nowhere' }],
                    },
                ],
            },
            'bell',
            missing('complication'),
        ],
        [
            'the threshold that starts a timer',
            { timers: [{ id: 'bell', name: 'Bell', rounds: 2, startsWhen: { threshold: 'nowhere' } }] },
            'bell',
            missing('threshold'),
        ],
        [
            'the targets of a library Edge Point',
            { edgeLibrary: [{ id: 'seal', name: 'Seal', restriction: { text: 'Paperwork', targets: ['nowhere'] } }] },
            'seal',
            { expected: ['obstacle', 'complication'], id: 'nowhere' },
        ],
        [
            'the effects of an extra day',
            { preparation: { extraDays: [{ id: 'day-two', effects: [{ kind: 'setFlag', flag: 'nowhere' }] }] } },
            'day-two',
            missing('flag'),
        ],
        [
            'an activity requirement',
            {
                preparation: {
                    activities: [
                        {
                            id: 'bribe',
                            name: 'Bribe',
                            requirements: { condition: { kind: 'activitySucceeded', activity: 'nowhere' } },
                        },
                    ],
                },
            },
            'bribe',
            missing('activity'),
        ],
        [
            'an activity result',
            {
                preparation: {
                    activities: [
                        {
                            id: 'bribe',
                            name: 'Bribe',
                            results: { success: { effects: [{ kind: 'grantEdgePoint', edgePoint: 'nowhere' }] } },
                        },
                    ],
                },
            },
            'bribe',
            missing('edgePoint'),
        ],
    ])('warns about an id that points at nothing in %s', (_label, parts, elementId, data) => {
        expect(warningsOf(parts)).toEqual([{ code: 'unknownReference', elementId, data }]);
    });

    it('accepts an id of the wrong kind no more than a missing one', () => {
        const parts = {
            flags: [{ id: 'warned', label: 'Warned' }],
            obstacles: [gated({ kind: 'bandReached', band: 'warned' })],
        };
        expect(warningsOf(parts)).toEqual([
            { code: 'unknownReference', elementId: 'gate', data: { expected: ['band'], id: 'warned' } },
        ]);
    });

    it('warns about an option that its element does not have', () => {
        const warnings = warningsOf({
            obstacles: [obstacle('gate')],
            complications: [
                {
                    ...dog,
                    triggers: [{ kind: 'criticalFailure', obstacle: 'gate', option: 'nowhere' }],
                },
            ],
            opportunities: [
                {
                    ...keys,
                    requirements: { condition: { kind: 'successOnOption', element: 'gate', option: 'missing' } },
                },
            ],
        });
        expect(warnings).toEqual([
            { code: 'unknownOption', elementId: 'dog', data: { element: 'gate', option: 'nowhere' } },
            { code: 'unknownOption', elementId: 'keys', data: { element: 'gate', option: 'missing' } },
        ]);
    });

    it('warns about the element, not the option, when a named option sits on an element that does not exist', () => {
        const parts = {
            opportunities: [
                {
                    ...keys,
                    requirements: { condition: { kind: 'successOnOption' as const, element: 'nowhere', option: 'a' } },
                },
            ],
        };
        expect(warningsOf(parts)).toEqual([
            {
                code: 'unknownReference',
                elementId: 'keys',
                data: { expected: ['obstacle', 'complication', 'opportunity', 'activity'], id: 'nowhere' },
            },
        ]);
    });
});

describe('checkDesign on obstacles and objectives', () => {
    it.each([
        [0, []],
        [1, [optionInput('a')]],
        [6, ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => optionInput(id))],
    ])('warns about an obstacle with %i options', (count, options) => {
        expect(warningsOf({ obstacles: [obstacle('gate', { options })] })).toEqual([
            { code: 'obstacleOptionCount', elementId: 'gate', data: { count, minimum: 2, maximum: 5 } },
        ]);
    });

    it.each([2, 5])('accepts an obstacle with %i options', (count) => {
        const options = ['a', 'b', 'c', 'd', 'e'].slice(0, count).map((id) => optionInput(id));
        expect(warningsOf({ obstacles: [obstacle('gate', { options })] })).toEqual([]);
    });

    const pooled = (target: number | { base: number; add: number; beyond: number }, obstacles: string[]) => ({
        id: 'vault',
        name: 'Vault',
        obstacles,
        completion: { kind: 'ipTarget' as const, target },
    });

    it('warns when the obstacles offered cannot reach an IP target', () => {
        const parts = { objectives: [pooled(5, ['gate', 'wall'])], obstacles: [obstacle('gate'), obstacle('wall')] };
        expect(warningsOf(parts)).toEqual([
            { code: 'ipTargetUnreachable', elementId: 'vault', data: { target: 5, available: 4, partySize: 1 } },
        ]);
    });

    it('accepts an IP target the obstacles offered reach exactly', () => {
        const parts = { objectives: [pooled(4, ['gate', 'wall'])], obstacles: [obstacle('gate'), obstacle('wall')] };
        expect(warningsOf(parts)).toEqual([]);
    });

    it('counts an individual obstacle once for each PC of the smallest party', () => {
        const parts = {
            objectives: [pooled(15, ['gate', 'wall'])],
            obstacles: [obstacle('gate', { ip: 10 }), obstacle('wall', { scope: 'individual', ip: 1 })],
        };
        expect(checkDesign(design(parts), { smallestParty: 3 })).toEqual([
            { code: 'ipTargetUnreachable', elementId: 'vault', data: { target: 15, available: 13, partySize: 3 } },
        ]);
        expect(checkDesign(design(parts), { smallestParty: 5 })).toEqual([]);
    });

    it('scales the target and the obstacles for the smallest party', () => {
        const parts = {
            objectives: [pooled({ base: 6, add: 1, beyond: 4 }, ['gate'])],
            obstacles: [obstacle('gate', { ip: { base: 6, add: 2, beyond: 5 } })],
        };
        expect(checkDesign(design(parts), { smallestParty: 4 })).toEqual([]);
        expect(checkDesign(design(parts), { smallestParty: 5 })).toEqual([
            { code: 'ipTargetUnreachable', elementId: 'vault', data: { target: 7, available: 6, partySize: 5 } },
        ]);
        expect(checkDesign(design(parts), { smallestParty: 6 })).toEqual([]);
    });
});

describe('checkDesign on required obstacles', () => {
    const closes = { closedWhen: { kind: 'apAtLeast', ap: 5 } };
    const pooled = (required: string[]) => ({
        id: 'vault',
        name: 'Vault',
        obstacles: ['gate', 'wall'],
        completion: { kind: 'ipTarget' as const, target: 2, required },
    });

    it('warns about a required obstacle that can close, which would leave the objective out of reach', () => {
        const parts = {
            objectives: [pooled(['gate', 'wall'])],
            obstacles: [obstacle('gate', closes), obstacle('wall')],
        };
        expect(warningsOf(parts)).toEqual([
            { code: 'requiredObstacleCanClose', elementId: 'vault', data: { obstacle: 'gate' } },
        ]);
    });

    it('accepts an obstacle that can close when the objective does not require it', () => {
        const parts = { objectives: [pooled(['wall'])], obstacles: [obstacle('gate', closes), obstacle('wall')] };
        expect(warningsOf(parts)).toEqual([]);
    });
});

describe('checkDesign on how complications and opportunities resolve', () => {
    const check = { options: [optionInput('run')] };
    const automatic = { automaticResult: {} };
    const sideEvents: [string, (extra: Record<string, unknown>) => Parts, string][] = [
        ['a complication', (extra) => ({ complications: [{ id: 'dog', name: 'Dog', ...extra }] }), 'dog'],
        ['an opportunity', (extra) => ({ opportunities: [{ id: 'keys', name: 'Keys', ...extra }] }), 'keys'],
    ];

    it.each(sideEvents)('accepts %s with a check or with an automatic result', (_label, parts) => {
        expect(warningsOf(parts(check))).toEqual([]);
        expect(warningsOf(parts(automatic))).toEqual([]);
    });

    it.each(sideEvents)('warns about %s with both, whose automatic result would never apply', (_label, parts, id) => {
        expect(warningsOf(parts({ ...check, ...automatic }))).toEqual([
            { code: 'automaticResultWithCheck', elementId: id, data: { options: 1 } },
        ]);
    });

    it.each(sideEvents)('warns about %s with neither, which nothing can resolve', (_label, parts, id) => {
        expect(warningsOf(parts({}))).toEqual([{ code: 'noCheckOrAutomaticResult', elementId: id, data: {} }]);
    });
});

describe('checkDesign on Edge Points granted when the run opens', () => {
    const rope = { kind: 'grantEdgePoint' as const, edgePoint: { name: 'Rope' } };
    const gate = (id: string, flag: string, effects: object[]) => ({
        id,
        name: id,
        scope: 'group' as const,
        ip: 1,
        options: twoOptions(),
        autoComplete: { when: { kind: 'flag' as const, flag }, effects: effects as never },
    });
    const flags = (open: boolean) => [
        { id: 'open', label: 'Open', initial: open },
        { id: 'through', label: 'Through' },
    ];

    it('warns about an obstacle that is complete from the start and grants an Edge Point', () => {
        expect(warningsOf({ flags: flags(true), obstacles: [gate('gate', 'open', [rope])] })).toEqual([
            { code: 'grantAtOpening', elementId: 'gate', data: { edgePoint: 'Rope' } },
        ]);
    });

    it('warns about one that another obstacle, complete from the start, completes in turn', () => {
        const first = gate('gate', 'open', [{ kind: 'setFlag', flag: 'through', value: true }]);
        const second = gate('door', 'through', [rope]);
        expect(warningsOf({ flags: flags(true), obstacles: [first, second] })).toEqual([
            { code: 'grantAtOpening', elementId: 'door', data: { edgePoint: 'Rope' } },
        ]);
    });

    it('accepts a grant that waits for something to happen in the run', () => {
        expect(warningsOf({ flags: flags(false), obstacles: [gate('gate', 'open', [rope])] })).toEqual([]);
    });
});

describe('checkDesign on faked preparation results', () => {
    const activity = (results: Record<string, unknown>) => ({
        preparation: {
            activities: [{ id: 'scout', name: 'Scout', options: [optionInput('watch')], results: results as never }],
        },
    });

    it('warns about a result faked as a degree the activity has no result for', () => {
        const parts = activity({ failure: { fakeAs: 'success' }, criticalFailure: { fakeAs: 'failure' } });
        expect(warningsOf(parts)).toEqual([
            { code: 'fakeAsWithoutResult', elementId: 'scout', data: { degree: 'failure', fakeAs: 'success' } },
        ]);
    });

    it('accepts a result faked as a degree that has a result', () => {
        const parts = activity({ success: { playerText: 'It works.' }, failure: { fakeAs: 'success' } });
        expect(warningsOf(parts)).toEqual([]);
    });
});

describe('checkDesign on opportunities that repeat until they succeed', () => {
    const untilSuccess = { id: 'keys', name: 'Keys', availability: 'untilSuccess' as const };

    it('warns about one with no check, which can never succeed and so never runs out', () => {
        expect(warningsOf({ opportunities: [{ ...untilSuccess, automaticResult: {} }] })).toEqual([
            { code: 'untilSuccessWithoutCheck', elementId: 'keys', data: {} },
        ]);
    });

    it('accepts one with a check', () => {
        expect(warningsOf({ opportunities: [{ ...untilSuccess, options: [optionInput('lift')] }] })).toEqual([]);
    });
});

describe('checkDesign on named options', () => {
    // A plain result button records a success on the obstacle only, so a condition that waits for a success on a named
    // option may never see it, wherever the condition sits.
    const named = { kind: 'successOnOption', element: 'gate', option: 'force' };
    const gate = obstacle('gate', { options: [optionInput('force'), optionInput('pick')] });
    const gateWith = (pick: Record<string, unknown>) =>
        obstacle('gate', { options: [optionInput('force'), optionInput('pick', pick)] });
    const override = { dcOverrides: [{ when: named, dc: { kind: 'fixed', value: 10 } }] };
    const nested = { kind: 'any', conditions: [{ kind: 'not', condition: named }] };

    it.each<[string, Parts, string]>([
        ['a DC override', { obstacles: [gateWith(override)] }, 'gate'],
        ['an option that closes, however deeply nested', { obstacles: [gateWith({ closedWhen: nested })] }, 'gate'],
        [
            'an obstacle requirement',
            { obstacles: [gate, obstacle('wall', { requirements: { condition: named } })] },
            'wall',
        ],
        ['an obstacle that closes', { obstacles: [gate, obstacle('wall', { closedWhen: named })] }, 'wall'],
        [
            'an obstacle that completes itself',
            { obstacles: [gate, obstacle('wall', { autoComplete: { when: named } })] },
            'wall',
        ],
        [
            'an objective that completes itself',
            {
                obstacles: [gate],
                objectives: [{ id: 'in', name: 'In', obstacles: ['gate'], autoComplete: named as never }],
            },
            'in',
        ],
        [
            'the condition on a trigger',
            { obstacles: [gate], complications: [{ ...dog, onlyIf: named as never }] },
            'dog',
        ],
        [
            'a trigger on a critical failure',
            {
                obstacles: [gate],
                complications: [{ ...dog, triggers: [{ kind: 'criticalFailure', obstacle: 'gate', option: 'force' }] }],
            },
            'dog',
        ],
        [
            'an opportunity requirement',
            { obstacles: [gate], opportunities: [{ ...keys, requirements: { condition: named as never } }] },
            'keys',
        ],
        [
            'an activity requirement',
            {
                obstacles: [gate],
                preparation: {
                    activities: [{ id: 'bribe', name: 'Bribe', requirements: { condition: named as never } }],
                },
            },
            'bribe',
        ],
    ])('warns when %s depends on a result that named an option', (_label, parts, elementId) => {
        expect(warningsOf(parts)).toEqual([
            { code: 'dependsOnNamedOption', elementId, data: { element: 'gate', option: 'force' } },
        ]);
    });

    it('warns once for each named option an element waits for', () => {
        const other = { kind: 'successOnOption', element: 'gate', option: 'pick' };
        const closedWhen = { kind: 'all', conditions: [named, other, named] };
        expect(
            warningsOf({ obstacles: [gate, obstacle('wall', { closedWhen, requirements: { condition: named } })] }),
        ).toEqual([
            { code: 'dependsOnNamedOption', elementId: 'wall', data: { element: 'gate', option: 'force' } },
            { code: 'dependsOnNamedOption', elementId: 'wall', data: { element: 'gate', option: 'pick' } },
        ]);
    });

    it('accepts a trigger on a critical failure on the obstacle, whichever option was rolled', () => {
        const triggers = [{ kind: 'criticalFailure' as const, obstacle: 'gate' }];
        expect(warningsOf({ obstacles: [gate], complications: [{ ...dog, triggers }] })).toEqual([]);
    });

    it('accepts a condition that waits for a success on the obstacle, which is always known', () => {
        const closedWhen = { kind: 'successOnObstacle', obstacle: 'gate' };
        expect(warningsOf({ obstacles: [gate, obstacle('wall', { closedWhen })] })).toEqual([]);
    });
});
