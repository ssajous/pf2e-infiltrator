import { describe, expect, it } from 'vitest';
import {
    blankDesign,
    dcAt,
    describeDesignFields,
    elementPath,
    formAt,
    pointerChoices,
} from '../../../src/rules/editing';
import { DEFINITIONS } from '../../../src/rules/schema/definitions';
import { design as designOf, optionInput, twoOptions } from '../helpers';
import { edited, exampleDesign } from './helpers';

const obstacle = (id: string, extra: object = {}) => ({
    id,
    name: `The ${id}`,
    scope: 'group' as const,
    ip: 1,
    options: twoOptions(),
    ...extra,
});
const waits = { kind: 'successOnOption' as const, element: 'door', option: 'pick' };
const design = designOf({
    flags: [{ id: 'barred', label: 'Doors barred' }],
    objectives: [{ id: 'in', name: 'Get in', obstacles: ['gate'] }],
    obstacles: [
        obstacle('gate', { closedWhen: waits }),
        obstacle('door', { options: [optionInput('pick', { approach: 'Pick the lock' }), optionInput('force')] }),
    ],
    complications: [{ id: 'dog', name: 'Dog', automaticResult: {} }],
    edgeLibrary: [{ id: 'pass', name: 'Pass', restriction: { text: 'At a door', targets: ['door'] } }],
    timers: [{ id: 'bell', name: 'Bell', rounds: 2, effects: [{ kind: 'grantEdgePoint', edgePoint: 'pass' }] }],
});

describe('pointerChoices', () => {
    it('offers the elements of the kinds a pointer takes, by id and name, in the order of the design', () => {
        expect(pointerChoices(design, 'objectives.in.obstacles.0')).toEqual([
            { id: 'gate', name: 'The gate', owner: 'obstacle' },
            { id: 'door', name: 'The door', owner: 'obstacle' },
        ]);
        expect(pointerChoices(design, 'edgeLibrary.pass.restriction.targets.0').map(({ id }) => id)).toEqual([
            'gate',
            'door',
            'dog',
        ]);
    });

    it('offers the options of the element that the field beside an option pointer names', () => {
        expect(pointerChoices(design, 'obstacles.gate.closedWhen.option')).toEqual([
            { id: 'pick', name: 'Pick the lock', owner: 'option' },
            { id: 'force', name: 'force', owner: 'option', unnamed: { within: 'The door' } },
        ]);
        expect(pointerChoices(design, 'obstacles.gate.closedWhen.element').map(({ id }) => id)).toEqual([
            'gate',
            'door',
            'dog',
        ]);
    });

    it('offers only the options of an element the pointer can mean, when two kinds share an id', () => {
        const fumbled = { kind: 'criticalFailure' as const, obstacle: 'x', option: 'a' };
        const shared = designOf({
            obstacles: [{ ...obstacle('x'), options: [optionInput('a'), optionInput('b')] }],
            complications: [{ id: 'x', name: 'X', options: [optionInput('c')], triggers: [fumbled] }],
        });
        expect(pointerChoices(shared, 'complications.x.triggers.0.option').map(({ id }) => id)).toEqual(['a', 'b']);
        const trigger = formAt(shared, 'complications.x.triggers.0');
        const option = trigger?.control === 'kindSwitch' ? trigger.fields.option : undefined;
        expect(option && 'pointsAt' in option && option.pointsAt?.map(({ id }) => id)).toEqual(['a', 'b']);
        // A new pointer at an option starts at an option of the obstacle, not of the complication of the same id.
        const added = edited(
            shared,
            { kind: 'remove', path: 'complications.x.triggers.0.option' },
            {
                kind: 'add',
                path: 'complications.x.triggers.0.option',
            },
        );
        expect(added.complications[0].triggers[0]).toEqual(fumbled);
    });

    it('offers the library for a grant, whichever way the Edge Point is written now', () => {
        expect(pointerChoices(design, 'timers.bell.effects.0.edgePoint')).toEqual([
            { id: 'pass', name: 'Pass', owner: 'edgePoint' },
        ]);
    });

    it('offers nothing where there is no pointer, or no such place', () => {
        expect(pointerChoices(design, 'obstacles.gate.name')).toEqual([]);
        expect(pointerChoices(design, 'obstacles.nowhere.name')).toEqual([]);
    });
});

describe('dcAt', () => {
    it('reads the DC at a path, and nothing where there is no DC', () => {
        expect(dcAt(design, 'obstacles.door.options.pick.dc')).toEqual({ kind: 'level', adjustment: 'standard' });
        expect(dcAt(design, 'obstacles.door.options.pick.approach')).toBeUndefined();
        expect(dcAt(design, 'obstacles.nowhere.options.pick.dc')).toBeUndefined();
    });
});

describe('DEFINITIONS', () => {
    it('names exactly the shapes the description lists once', () => {
        expect(Object.keys(describeDesignFields().definitions).sort()).toEqual(Object.values(DEFINITIONS).sort());
    });
});

describe('elementPath', () => {
    it('gives the path of the element with an id, wherever it is, for a checker warning to link to', () => {
        const banded = edited(blankDesign(), { kind: 'add', path: 'awareness.bands', text: 'Calm' });
        expect(elementPath(banded, 'threshold')).toBe('awareness.bands.calm.thresholds.threshold');
        expect(elementPath(design, 'dog')).toBe('complications.dog');
        expect(elementPath(design, 'pick')).toBeUndefined();
    });
});

describe('formAt', () => {
    it('gives a field with its value, its words and its path', () => {
        expect(formAt(design, 'obstacles.gate.name')).toEqual({
            path: 'obstacles.gate.name',
            label: 'Editor.Design.obstacles.name.Label',
            hint: 'Editor.Design.obstacles.name.Hint',
            optional: false,
            seen: expect.any(String),
            control: 'text',
            form: 'line',
            required: true,
            value: 'The gate',
        });
    });

    it('hands a leaf what its control says and nothing that only the rules read', () => {
        const banded = edited(blankDesign(), { kind: 'add', path: 'awareness.bands', text: 'Calm' });
        const from = formAt(banded, 'awareness.bands.calm.thresholds.threshold.from');
        expect(Object.keys(from ?? {}).sort()).toEqual(
            ['control', 'hint', 'integer', 'label', 'min', 'optional', 'path', 'seen', 'value'].sort(),
        );
    });

    it('lists the items of a list by their own paths, and the kinds a new item can be', () => {
        const obstacles = formAt(design, 'obstacles');
        expect(obstacles).toMatchObject({ control: 'list', keyed: 'obstacle', min: 0 });
        expect(obstacles?.control === 'list' && obstacles.items.map(({ path }) => path)).toEqual([
            'obstacles.gate',
            'obstacles.door',
        ]);
        const effects = formAt(design, 'timers.bell.effects');
        expect(effects?.control === 'list' && effects.items.map(({ path }) => path)).toEqual(['timers.bell.effects.0']);
        expect(effects?.control === 'list' && effects.kinds?.[0]).toEqual({
            value: 'ap',
            label: 'Editor.Effect.Kind.ap',
        });
    });

    it('resolves a kind-switched value to the fields of the kind it is, and names the shape it has', () => {
        const condition = formAt(design, 'obstacles.gate.closedWhen');
        expect(condition).toMatchObject({
            control: 'kindSwitch',
            kind: 'successOnOption',
            definition: 'Condition',
            optional: true,
        });
        if (condition?.control !== 'kindSwitch') return;
        expect(Object.keys(condition.fields)).toEqual(['element', 'option']);
        expect(condition.kinds.map(({ value }) => value)).toContain('all');
        expect(condition.fields.option).toMatchObject({
            path: 'obstacles.gate.closedWhen.option',
            control: 'optionPointer',
            value: 'pick',
            pointsAt: [
                { id: 'pick', name: 'Pick the lock', owner: 'option' },
                { id: 'force', name: 'force', owner: 'option', unnamed: { within: 'The door' } },
            ],
        });
    });

    it('says which alternative a value is written in and which it could be', () => {
        expect(formAt(design, 'obstacles.gate.ip')).toMatchObject({
            control: 'number',
            value: 1,
            definition: 'ScaledNumber',
            alternative: 'number',
            alternatives: [
                { value: 'number', label: 'Editor.ScaledNumber.As.number' },
                { value: 'group', label: 'Editor.ScaledNumber.As.group' },
            ],
        });
        expect(formAt(design, 'timers.bell.effects.0.edgePoint')).toMatchObject({
            control: 'pointer',
            alternative: 'pointer',
        });
    });

    it('shows an optional field that is left out as absent, and an entry for every degree', () => {
        expect(formAt(design, 'obstacles.door.closedWhen')).toMatchObject({
            control: 'absent',
            optional: true,
            definition: 'Condition',
        });
        const results = formAt(design, 'obstacles.door.results');
        // Each entry carries the same label, the result's own, so the words that tell them apart come with the keys.
        expect(results?.control === 'byKey' && results.keys).toEqual([
            { value: 'criticalSuccess', label: 'Degree.criticalSuccess' },
            { value: 'success', label: 'Degree.success' },
            { value: 'failure', label: 'Degree.failure' },
            { value: 'criticalFailure', label: 'Degree.criticalFailure' },
        ]);
        expect(
            results?.control === 'byKey' && Object.values(results.entries).map(({ path, control }) => [path, control]),
        ).toEqual([
            ['obstacles.door.results.criticalSuccess', 'absent'],
            ['obstacles.door.results.success', 'absent'],
            ['obstacles.door.results.failure', 'absent'],
            ['obstacles.door.results.criticalFailure', 'absent'],
        ]);
        expect(results?.control === 'byKey' && results.keys.map(({ value, label }) => [value, label])).toEqual([
            ['criticalSuccess', 'Degree.criticalSuccess'],
            ['success', 'Degree.success'],
            ['failure', 'Degree.failure'],
            ['criticalFailure', 'Degree.criticalFailure'],
        ]);
    });

    it('gives the whole design with no path, and nothing for a place the design does not have', () => {
        const whole = formAt(exampleDesign());
        expect(whole?.control === 'group' && Object.keys(whole.fields)).toEqual(Object.keys(exampleDesign()));
        expect(formAt(design, 'obstacles.nowhere')).toBeUndefined();
    });
});
