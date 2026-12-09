import { describe, expect, it } from 'vitest';
import { designJsonSchema, parseDesign } from '../../../src/rules/schema/design';
import { design, designInput, optionInput, twoOptions } from '../helpers';

function errorsOf(raw: unknown) {
    const parsed = parseDesign(raw);
    if (parsed.ok) expect.fail('expected the design to be rejected');
    return parsed.errors;
}

describe('parseDesign defaults', () => {
    it('fills a minimal design with defaults', () => {
        expect(design()).toEqual({
            schemaVersion: 1,
            round: '',
            clock: { enabled: true, amount: 1, changes: [] },
            startOptions: [],
            flags: [],
            awareness: {
                bands: [],
                failAt: 10,
                failure: { gmText: '', playerText: '' },
                dcIncreaseAppliesTo: 'obstacles',
                floor: 'none',
                jump: { offered: true, oncePerEncounter: false },
                reasons: [],
            },
            success: { gmText: '', playerText: '' },
            objectives: [],
            obstacles: [],
            complications: [],
            opportunities: [],
            timers: [],
            edgeLibrary: [],
            preparation: { limits: {}, extraDays: [], activities: [] },
            howItWorks: '',
        });
    });

    it('fills an obstacle and its check option', () => {
        const [obstacle] = design({
            obstacles: [{ id: 'gate', name: 'Gate', scope: 'group', ip: 2, options: [optionInput('sneak')] }],
        }).obstacles;
        expect(obstacle).toEqual({
            id: 'gate',
            name: 'Gate',
            scope: 'group',
            ip: 2,
            gmText: '',
            playerText: '',
            art: '',
            sizeNote: '',
            twists: '',
            payoff: '',
            requirements: { text: '' },
            options: [
                {
                    id: 'sneak',
                    roll: { kind: 'skill', skill: 'stealth' },
                    dc: { kind: 'level', adjustment: 'standard' },
                    approach: '',
                    difficulty: 'auto',
                    secret: false,
                    onSuccess: [],
                    dcOverrides: [],
                },
            ],
            results: {},
        });
    });

    it('fills an objective, a band, a start option and a flag', () => {
        const parsed = design({
            objectives: [{ id: 'in', name: 'Get in', obstacles: [] }],
            awareness: { failAt: 10, bands: [{ id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] }] },
            startOptions: [{ id: 'quiet', label: 'Quiet', setFlags: [{ flag: 'warned' }] }],
            flags: [{ id: 'warned', label: 'Warned' }],
        });
        expect(parsed.objectives[0]).toEqual({
            id: 'in',
            name: 'Get in',
            gmText: '',
            playerText: '',
            hidden: false,
            order: 'any',
            obstacles: [],
            completion: { kind: 'allObstacles' },
        });
        expect(parsed.awareness.bands[0]).toEqual({
            id: 'calm',
            name: 'Calm',
            gmText: '',
            playerText: '',
            successText: '',
            thresholds: [{ id: 'calm-0', from: 0, gmText: '' }],
        });
        expect(parsed.startOptions[0]).toEqual({
            id: 'quiet',
            label: 'Quiet',
            ap: 0,
            minimumAp: 0,
            setFlags: [{ flag: 'warned', value: true }],
            skipObjectives: [],
        });
        expect(parsed.flags[0]).toEqual({ id: 'warned', label: 'Warned', initial: false });
    });

    it('fills a complication, an opportunity, a timer and an Edge Point', () => {
        const parsed = design({
            complications: [{ id: 'dog', name: 'Dog' }],
            opportunities: [{ id: 'keys', name: 'Keys' }],
            timers: [{ id: 'bell', name: 'Bell', rounds: 3 }],
            edgeLibrary: [{ id: 'seal', name: 'Seal' }],
        });
        const sideEvent = { art: '', gmText: '', playerText: '', options: [], results: {} };
        expect(parsed.complications[0]).toEqual({
            id: 'dog',
            name: 'Dog',
            ...sideEvent,
            triggers: [],
            rollers: { kind: 'onePc' },
            blocks: 'rollers',
        });
        expect(parsed.opportunities[0]).toEqual({
            id: 'keys',
            name: 'Keys',
            ...sideEvent,
            availability: 'once',
            requirements: { text: '' },
        });
        expect(parsed.timers[0]).toEqual({
            id: 'bell',
            name: 'Bell',
            rounds: 3,
            gmText: '',
            playerText: '',
            effects: [],
        });
        expect(parsed.edgeLibrary[0]).toEqual({ id: 'seal', name: 'Seal', playerText: '', gmTruth: '', kind: 'good' });
    });

    it('fills preparation', () => {
        const { preparation } = design({
            preparation: {
                extraDays: [{ id: 'day-two' }],
                activities: [{ id: 'scout', name: 'Scout', results: { failure: { fakeAs: 'success' } } }],
            },
        });
        expect(preparation.extraDays[0]).toEqual({ id: 'day-two', gmText: '', playerText: '', effects: [] });
        expect(preparation.activities[0]).toEqual({
            id: 'scout',
            name: 'Scout',
            traits: [],
            hidden: false,
            cost: '',
            requirements: { text: '' },
            options: [],
            results: { failure: { gmText: '', playerText: '', effects: [], fakeAs: 'success' } },
        });
    });

    it('parses its own output again without changing it', () => {
        const once = design({
            obstacles: [
                {
                    id: 'gate',
                    name: 'Gate',
                    scope: 'individual',
                    ip: { base: 2, add: 1, beyond: 4 },
                    options: twoOptions(),
                },
            ],
            complications: [{ id: 'dog', name: 'Dog', automaticResult: { effects: [{ kind: 'ap', amount: 1 }] } }],
        });
        const twice = parseDesign(once);
        expect(twice).toEqual({ ok: true, design: once });
    });
});

describe('parseDesign kinds', () => {
    // The tables below hold one row per kind, so their rows are typed loosely and checked by the parser.
    type Row = Record<string, unknown>;
    const optionWith = (extra: Row) =>
        design({ obstacles: [{ id: 'o', name: 'O', scope: 'group', ip: 1, options: [optionInput('a', extra)] }] })
            .obstacles[0].options[0];

    it.each([
        [
            { kind: 'flag', flag: 'f' },
            { kind: 'flag', flag: 'f', value: true },
        ],
        [{ kind: 'flag', flag: 'f', value: false }],
        [{ kind: 'obstacleOvercome', obstacle: 'o' }],
        [{ kind: 'objectiveComplete', objective: 'o' }],
        [{ kind: 'successOnObstacle', obstacle: 'o' }],
        [{ kind: 'successOnOption', element: 'o', option: 'a' }],
        [{ kind: 'apAtLeast', ap: 5 }],
        [{ kind: 'apBelow', ap: 5 }],
        [{ kind: 'bandReached', band: 'b' }],
        [{ kind: 'thresholdReached', threshold: 't' }],
        [{ kind: 'activitySucceeded', activity: 'a' }],
        [{ kind: 'roundAtLeast', round: 3 }],
        [{ kind: 'unspentEdgePoints', equals: 0 }],
        [
            {
                kind: 'all',
                conditions: [
                    { kind: 'apAtLeast', ap: 1 },
                    { kind: 'not', condition: { kind: 'apBelow', ap: 9 } },
                ],
            },
        ],
        [{ kind: 'any', conditions: [] }],
        [{ kind: 'not', condition: { kind: 'any', conditions: [{ kind: 'roundAtLeast', round: 2 }] } }],
    ])('accepts the condition %j', (condition: Row, parsed: Row = condition) => {
        expect(optionWith({ closedWhen: condition }).closedWhen).toEqual(parsed);
    });

    it.each([
        [
            { kind: 'ap', amount: -1 },
            { kind: 'ap', amount: -1, pool: 'visible' },
        ],
        [{ kind: 'ap', amount: 2, pool: 'hidden' }],
        [{ kind: 'jumpToNextBand' }],
        [{ kind: 'jumpToBand', band: 'b' }],
        [{ kind: 'ip', obstacle: 'o', amount: 1 }],
        [{ kind: 'grantEdgePoint', edgePoint: 'seal' }],
        [
            {
                kind: 'grantEdgePoint',
                edgePoint: { name: 'Tip', kind: 'leaky', hiddenAp: { amount: 1, when: 'spent' } },
            },
            {
                kind: 'grantEdgePoint',
                edgePoint: {
                    name: 'Tip',
                    playerText: '',
                    gmTruth: '',
                    kind: 'leaky',
                    hiddenAp: { amount: 1, when: 'spent' },
                },
            },
        ],
        [{ kind: 'startTimer', timer: 't' }],
        [{ kind: 'triggerComplication', complication: 'c' }],
        [
            { kind: 'setFlag', flag: 'f' },
            { kind: 'setFlag', flag: 'f', value: true },
        ],
        [{ kind: 'bonusNote', text: '+1 circumstance to the next check' }],
        [{ kind: 'encounterNote', text: 'Two guards attack' }],
    ])('accepts the effect %j', (effect: Row, parsed: Row = effect) => {
        expect(optionWith({ onSuccess: [effect] }).onSuccess).toEqual([parsed]);
    });

    it.each([
        [{ kind: 'skill', skill: 'thievery' }],
        [{ kind: 'perception' }],
        [{ kind: 'save', save: 'will' }],
        [{ kind: 'lore', name: 'Sailing Lore' }],
        [{ kind: 'flat' }],
        [{ kind: 'action', action: 'create-a-diversion', variant: 'gesture' }],
        [{ kind: 'action', action: 'sneak' }],
        [{ kind: 'strike' }],
    ])('accepts the roll %j', (roll: Row) => {
        expect(optionWith({ roll }).roll).toEqual(roll);
    });

    it.each([
        [{ kind: 'fixed', value: 22 }],
        [{ kind: 'level', adjustment: 'veryHard' }],
        [{ kind: 'level' }, { kind: 'level', adjustment: 'standard' }],
    ])('accepts the DC %j', (dc: Row, parsed: Row = dc) => {
        expect(optionWith({ dc, dcOverrides: [{ when: { kind: 'apAtLeast', ap: 1 }, dc }] })).toMatchObject({
            dc: parsed,
            dcOverrides: [{ dc: parsed }],
        });
    });

    it.each([
        [{ kind: 'allObstacles' }],
        [{ kind: 'ipTarget', target: { base: 6, add: 1, beyond: 4 }, required: ['o'] }],
        [
            { kind: 'ipTarget', target: 6 },
            { kind: 'ipTarget', target: 6, required: [] },
        ],
        [{ kind: 'pickN', count: 2 }],
        [{ kind: 'eachPcAnyOne' }],
    ])('accepts the completion %j', (completion: Row, parsed: Row = completion) => {
        const objectives = [{ id: 'in', name: 'In', obstacles: [], completion: completion as never }];
        const [objective] = design({ objectives }).objectives;
        expect(objective.completion).toEqual(parsed);
    });

    it.each([
        [{ kind: 'thresholdFirstReached', threshold: 't' }],
        [{ kind: 'thresholdEveryTime', threshold: 't' }],
        [{ kind: 'criticalFailure', obstacle: 'o' }],
        [{ kind: 'criticalFailure', obstacle: 'o', option: 'a' }],
        [{ kind: 'round', round: 4 }],
    ])('accepts the trigger %j', (trigger: Row) => {
        const complications = [{ id: 'dog', name: 'Dog', triggers: [trigger as never] }];
        const [complication] = design({ complications }).complications;
        expect(complication.triggers).toEqual([trigger]);
    });

    it.each([
        [{ kind: 'onePc' }],
        [{ kind: 'everyPc' }],
        [
            {
                kind: 'groupScored',
                rules: [
                    { successes: 'moreThanHalf', degree: 'success' },
                    { successes: 'exactlyHalf', degree: 'failure' },
                    { successes: 'none', degree: 'criticalFailure' },
                    { successes: 'fewerThanHalf', degree: 'failure' },
                ],
            },
        ],
    ])('accepts the rollers %j', (rollers: Row) => {
        const complications = [{ id: 'dog', name: 'Dog', rollers: rollers as never }];
        const [complication] = design({ complications }).complications;
        expect(complication.rollers).toEqual(rollers);
    });
});

describe('parseDesign errors', () => {
    it('reports a missing required field with its path', () => {
        expect(errorsOf({ schemaVersion: 1 })).toEqual([
            { path: ['awareness'], code: 'invalid_type', data: { expected: 'object' } },
        ]);
        expect(errorsOf(designInput({ awareness: {} as never }))).toEqual([
            { path: ['awareness', 'failAt'], code: 'invalid_type', data: { expected: 'number' } },
        ]);
    });

    it('reports a wrong type deep inside the design with its path', () => {
        const raw = designInput({
            obstacles: [
                {
                    id: 'gate',
                    name: 'Gate',
                    scope: 'group',
                    ip: 1,
                    options: [optionInput('a', { dc: { kind: 'fixed', value: 'high' } as never })],
                },
            ],
        });
        expect(errorsOf(raw)).toEqual([
            { path: ['obstacles', 0, 'options', 0, 'dc', 'value'], code: 'invalid_type', data: { expected: 'number' } },
        ]);
    });

    it('reports a wrong type inside a nested condition', () => {
        const condition = { kind: 'all', conditions: [{ kind: 'not', condition: { kind: 'apAtLeast', ap: 'lots' } }] };
        const raw = designInput({
            objectives: [{ id: 'in', name: 'In', obstacles: [], autoComplete: condition as never }],
        });
        expect(errorsOf(raw)).toEqual([
            {
                path: ['objectives', 0, 'autoComplete', 'conditions', 0, 'condition', 'ap'],
                code: 'invalid_type',
                data: { expected: 'number' },
            },
        ]);
    });

    it('reports an unknown kind, naming the kinds that exist', () => {
        const raw = designInput({
            timers: [{ id: 'bell', name: 'Bell', rounds: 2, effects: [{ kind: 'explode' } as never] }],
        });
        const [error] = errorsOf(raw);
        expect(error).toMatchObject({ path: ['timers', 0, 'effects', 0, 'kind'], code: 'invalid_union' });
        expect(error.data.options).toContain('triggerComplication');
    });

    it('reports a misspelled field instead of dropping it', () => {
        const raw = designInput({ flags: [{ id: 'warned', label: 'Warned', inital: true } as never] });
        expect(errorsOf(raw)).toEqual([{ path: ['flags', 0], code: 'unrecognized_keys', data: { keys: ['inital'] } }]);
    });

    it('reports every problem, not only the first', () => {
        const raw = designInput({ round: 10 as never, howItWorks: false as never });
        expect(errorsOf(raw).map((error) => error.path)).toEqual([['round'], ['howItWorks']]);
    });

    it.each(['has space', 'a:b', 'a,b', '', '-leading'])('rejects the id %j', (id) => {
        const [error] = errorsOf(designInput({ flags: [{ id, label: 'Flag' }] }));
        expect(error.path).toEqual(['flags', 0, 'id']);
    });

    it('rejects an empty action slug and an empty rules link', () => {
        const option = optionInput('a', { roll: { kind: 'action', action: '' } });
        const raw = designInput({
            complications: [{ id: 'dog', name: 'Dog', options: [option] }],
            preparation: { activities: [{ id: 'scout', name: 'Scout', uuid: '' }] },
        });
        expect(errorsOf(raw).map((error) => error.path)).toEqual([
            ['complications', 0, 'options', 0, 'roll', 'action'],
            ['preparation', 'activities', 0, 'uuid'],
        ]);
    });

    it('requires hidden Awareness Points on a leaky Edge Point', () => {
        const raw = designInput({ edgeLibrary: [{ id: 'tip', name: 'Tip', kind: 'leaky' } as never] });
        expect(errorsOf(raw)).toEqual([
            { path: ['edgeLibrary', 0, 'hiddenAp'], code: 'invalid_type', data: { expected: 'object' } },
        ]);
    });

    it.each(['good', 'dud', 'cursed', undefined])('allows no hidden Awareness Points on a %s Edge Point', (kind) => {
        const edgePoint = { id: 'tip', name: 'Tip', kind, hiddenAp: { amount: 1, when: 'spent' } };
        expect(errorsOf(designInput({ edgeLibrary: [edgePoint as never] }))).toEqual([
            { path: ['edgeLibrary', 0], code: 'unrecognized_keys', data: { keys: ['hiddenAp'] } },
        ]);
    });

    it('rejects another schema version', () => {
        expect(errorsOf({ ...designInput(), schemaVersion: 2 })[0].path).toEqual(['schemaVersion']);
    });

    it.each([null, undefined, 'design', 7, []])('rejects %j without throwing', (raw) => {
        expect(errorsOf(raw)).toEqual([{ path: [], code: 'invalid_type', data: { expected: 'object' } }]);
    });

    it('reports each shape a value could have taken, with paths from that value', () => {
        const grant = { kind: 'grantEdgePoint', edgePoint: { nam: 'Tip' } };
        const raw = designInput({ timers: [{ id: 'bell', name: 'Bell', rounds: 2, effects: [grant as never] }] });
        expect(errorsOf(raw)).toEqual([
            {
                path: ['timers', 0, 'effects', 0, 'edgePoint'],
                code: 'invalid_union',
                data: {
                    branches: [
                        [{ path: [], code: 'invalid_type', data: { expected: 'string' } }],
                        [
                            { path: ['name'], code: 'invalid_type', data: { expected: 'string' } },
                            { path: [], code: 'unrecognized_keys', data: { keys: ['nam'] } },
                        ],
                    ],
                },
            },
        ]);
    });

    it('carries no prose, only codes and data', () => {
        const raw = designInput({
            obstacles: [{ id: 'gate', name: 'Gate', scope: 'group', ip: 'two' as never, options: [] }],
        });
        expect(JSON.stringify(errorsOf(raw))).not.toMatch(/message|note|Invalid/);
    });
});

describe('designJsonSchema', () => {
    const schema = designJsonSchema() as {
        required: string[];
        additionalProperties: boolean;
        properties: Record<string, unknown>;
        $defs: Record<string, { oneOf: { properties: { kind: { const: string } } }[] }>;
    };
    const kindsOf = (definition: string) =>
        schema.$defs[definition].oneOf.map((option) => option.properties.kind.const);

    it('describes what an author writes: only fields without a default are required', () => {
        expect(schema.required).toEqual(['schemaVersion', 'awareness']);
        expect(schema.additionalProperties).toBe(false);
        expect(Object.keys(schema.properties)).toEqual(Object.keys(design()));
    });

    it('describes the recursive condition by reference', () => {
        expect(JSON.stringify(schema.$defs.Condition)).toContain('"$ref":"#/$defs/Condition"');
        expect(kindsOf('Condition')).toEqual(
            expect.arrayContaining(['all', 'any', 'not', 'flag', 'unspentEdgePoints']),
        );
    });

    it('lists every effect kind', () => {
        expect(kindsOf('Effect')).toEqual([
            'ap',
            'jumpToNextBand',
            'jumpToBand',
            'ip',
            'grantEdgePoint',
            'startTimer',
            'triggerComplication',
            'setFlag',
            'bonusNote',
            'encounterNote',
        ]);
    });

    it('is plain JSON', () => {
        expect(JSON.parse(JSON.stringify(schema))).toEqual(schema);
    });
});
