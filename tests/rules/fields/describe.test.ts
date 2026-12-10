import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { type Field, type FieldDescription, describeDesignFields } from '../../../src/rules/fields';
import { fieldKeys } from '../../../src/rules/fields/keys';
import { kindUnion } from '../../../src/rules/kinds';
import { designJsonSchema } from '../../../src/rules/schema/design';
import { fieldMeta, withChoiceWords } from '../../../src/rules/schema/field-meta';

const description = describeDesignFields();
const { root, definitions } = description;

/** The field at a dotted path of field names. A list is stepped through to its item, a kind is named as `<kind>`. */
function at(path: string, from: Field = root): Field {
    return path.split('.').reduce((field: Field, step): Field => {
        const held = field.control === 'list' ? field.item : field;
        const shape = held.control === 'definition' ? definitions[held.name] : held;
        if (shape.control === 'group' && step in shape.fields) return shape.fields[step];
        if (shape.control === 'kindSwitch') {
            const kind = shape.kinds.find((candidate) => `<${candidate.kind}>` === step);
            if (kind) return { ...shape, control: 'group', fields: kind.fields } as Field;
            if (step in shape.shared) return shape.shared[step];
        }
        if (shape.control === 'byKey' && step === '*') return shape.value;
        return expect.fail(`no field "${step}" in "${path}"`);
    }, from);
}
const stem = (name: string) => ({ label: `Editor.${name}.Label`, hint: `Editor.${name}.Hint` });

describe('describeDesignFields', () => {
    it('gives the same plain data every time', () => {
        expect(describeDesignFields()).toBe(description);
        expect(JSON.parse(JSON.stringify(description))).toEqual(description);
    });

    it('describes a line of text, and says when it needs at least one character', () => {
        expect(at('round')).toEqual({
            ...stem('Design.round'),
            control: 'text',
            form: 'line',
            required: false,
            optional: false,
            default: '',
        });
        expect(at('obstacles.name')).toMatchObject({ control: 'text', form: 'line', required: true });
        expect('default' in at('obstacles.name')).toBe(false);
    });

    it('describes long text, rich text and an image path as the schema marks them', () => {
        expect(at('obstacles.gmText')).toMatchObject({ control: 'text', form: 'long', required: false, default: '' });
        expect(at('obstacles.twists')).toMatchObject({ control: 'text', form: 'rich' });
        expect(at('howItWorks')).toMatchObject({ control: 'text', form: 'rich' });
        expect(at('obstacles.art')).toMatchObject({ control: 'text', form: 'image' });
        expect(at('complications.art')).toMatchObject({ control: 'text', form: 'image' });
    });

    it('describes a number with its bounds, and leaves out a bound an author need not know', () => {
        expect(at('awareness.failAt')).toEqual({
            ...stem('Design.awareness.failAt'),
            control: 'number',
            integer: true,
            min: 1,
            optional: false,
        });
        expect(at('clock.amount')).toEqual({
            ...stem('Design.clock.amount'),
            control: 'number',
            integer: true,
            optional: false,
            default: 1,
        });
        expect(at('awareness.bands.thresholds.dcIncrease')).toMatchObject({
            control: 'number',
            min: 0,
            optional: true,
        });
    });

    it('describes a toggle and a choice with the key of each choice', () => {
        expect(at('clock.enabled')).toMatchObject({ control: 'toggle', default: true });
        expect(at('obstacles.scope')).toEqual({
            ...stem('Design.obstacles.scope'),
            control: 'choice',
            optional: false,
            choices: [
                { value: 'group', label: 'Editor.Design.obstacles.scope.Choice.group' },
                { value: 'individual', label: 'Editor.Design.obstacles.scope.Choice.individual' },
            ],
        });
    });

    it('takes the words of a degree from where the language file already has them', () => {
        const fakeAs = at('preparation.activities.results.*.fakeAs');
        expect(fakeAs).toMatchObject({ control: 'choice', optional: true });
        expect(fakeAs.control === 'choice' && fakeAs.choices[0]).toEqual({
            value: 'criticalSuccess',
            label: 'Degree.criticalSuccess',
        });
    });

    it('takes the words the module already has for a pool, an availability and a kind of Edge Point', () => {
        const pool = at('<ap>.pool', definitions.Effect);
        expect(pool.control === 'choice' && pool.choices.map(({ label }) => label)).toEqual([
            'GmView.Pool.visible',
            'GmView.Pool.hidden',
        ]);
        const availability = at('opportunities.availability');
        expect(availability.control === 'choice' && availability.choices[0].label).toBe('GmView.Availability.once');
        const edgePoint = definitions.EdgePoint;
        expect(edgePoint.control === 'kindSwitch' && edgePoint.kinds.map(({ label }) => label)).toEqual([
            'GmView.EdgePoints.Kind.good',
            'GmView.EdgePoints.Kind.dud',
            'GmView.EdgePoints.Kind.cursed',
            'GmView.EdgePoints.Kind.leaky',
        ]);
        const when = at('<leaky>.hiddenAp.when', definitions.EdgePoint);
        expect(when.control === 'choice' && when.choices.map(({ label }) => label)).toEqual([
            'GmView.EdgePoints.When.gained',
            'GmView.EdgePoints.When.spent',
        ]);
    });

    it('takes the words the module already has for some values only, and for the kinds of a union', () => {
        const roll = at('roll', definitions.CheckOption);
        expect(roll.control === 'kindSwitch' && roll.kinds.map(({ label }) => label)).toEqual([
            'Editor.CheckOption.roll.Kind.skill',
            'Roll.Perception',
            'Editor.CheckOption.roll.Kind.save',
            'Editor.CheckOption.roll.Kind.lore',
            'Roll.Flat',
            'Editor.CheckOption.roll.Kind.action',
            'Roll.Strike',
        ]);
        const difficulty = at('difficulty', definitions.CheckOption);
        expect(difficulty.control === 'choice' && difficulty.choices.map(({ label }) => label)).toEqual([
            'Card.Difficulty.easier',
            'Card.Difficulty.harder',
            'Editor.CheckOption.difficulty.Choice.none',
            'Editor.CheckOption.difficulty.Choice.auto',
        ]);
        const rollers = at('complications.rollers');
        expect(rollers.control === 'kindSwitch' && rollers.kinds.map(({ label }) => label)).toEqual([
            'GmView.Rollers.onePc',
            'GmView.Rollers.everyPc',
            'GmView.Rollers.groupScored',
        ]);
        const blocks = at('complications.blocks');
        expect(blocks.control === 'choice' && blocks.choices[2].label).toBe('GmView.Rollers.everyPc');
    });

    it('takes the words for when a leaky Edge Point leaks from where the GM view has them', () => {
        const when = at('<leaky>.hiddenAp.when', definitions.EdgePoint);
        expect(when.control === 'choice' && when.choices.map(({ label }) => label)).toEqual([
            'GmView.EdgePoints.When.gained',
            'GmView.EdgePoints.When.spent',
        ]);
    });

    it('says by which rule a new value starts, where the least that parses would take effect at once', () => {
        expect(at('obstacles.closedWhen')).toMatchObject({ starts: 'neverHolds' });
        expect(at('obstacles.autoComplete')).toMatchObject({ starts: 'neverCompletes' });
        expect(at('objectives.autoComplete')).toMatchObject({ starts: 'neverHolds' });
        expect(at('objectives.completion')).toMatchObject({ starts: 'reachableTarget' });
        expect(at('closedWhen', definitions.CheckOption)).toMatchObject({ starts: 'neverHolds' });
        expect(at('dcOverrides', definitions.CheckOption)).toMatchObject({ item: { starts: 'optionsOwnDc' } });
        expect(at('clock.changes')).toMatchObject({ item: { starts: 'nextClockChange' } });
        expect('starts' in at('obstacles.requirements.condition')).toBe(false);
    });

    it('marks the list of pointers whose elements belong to the element it is in', () => {
        expect(at('objectives.obstacles')).toMatchObject({ control: 'list', groups: true });
        expect('groups' in at('startOptions.skipObjectives')).toBe(false);
    });

    it('describes the schema version as a constant', () => {
        expect(at('schemaVersion')).toMatchObject({ control: 'constant', value: 1 });
    });

    it('describes an own id with what it is the id of', () => {
        expect(at('obstacles.id')).toMatchObject({ control: 'id', owner: 'obstacle' });
        expect(at('awareness.bands.thresholds.id')).toMatchObject({ control: 'id', owner: 'threshold' });
        expect(at('obstacles.options.id')).toMatchObject({ control: 'id', owner: 'option' });
        expect(at('edgeLibrary.id')).toMatchObject({ control: 'id', owner: 'edgePoint' });
    });

    it('describes a pointer with the kinds of element it may point at', () => {
        expect(at('objectives.obstacles')).toMatchObject({
            control: 'list',
            item: { control: 'pointer', to: ['obstacle'] },
        });
        expect(at('timers.startsWhen.threshold')).toMatchObject({ control: 'pointer', to: ['threshold'] });
        expect(at('edgeLibrary.restriction.targets')).toMatchObject({
            control: 'list',
            item: { control: 'pointer', to: ['obstacle', 'complication'] },
        });
        expect(at('<successOnOption>.element', definitions.Condition)).toMatchObject({
            control: 'pointer',
            to: ['obstacle', 'complication', 'opportunity', 'activity'],
        });
    });

    it('describes a pointer at an option with the field that says whose option it is', () => {
        expect(at('<successOnOption>.option', definitions.Condition)).toMatchObject({
            control: 'optionPointer',
            element: 'element',
            optional: false,
        });
        expect(at('complications.triggers.<criticalFailure>.option')).toMatchObject({
            control: 'optionPointer',
            element: 'obstacle',
            optional: true,
        });
    });

    it('describes a list, with the fewest items it takes, and says when its items are addressed by id', () => {
        expect(at('obstacles')).toMatchObject({ control: 'list', min: 0, keyed: 'obstacle', default: [] });
        expect(at('obstacles.options')).toMatchObject({ control: 'list', keyed: 'option' });
        expect(at('edgeLibrary')).toMatchObject({ control: 'list', keyed: 'edgePoint' });
        expect('keyed' in at('clock.changes')).toBe(false);
        expect(at('complications.rollers.<groupScored>.rules')).toMatchObject({ control: 'list', min: 1 });
    });

    it('describes a group with its fields and the default the whole of it has', () => {
        const clock = at('clock');
        expect(clock).toMatchObject({ control: 'group', default: { enabled: true, amount: 1, changes: [] } });
        expect(clock.control === 'group' && Object.keys(clock.fields)).toEqual(['enabled', 'amount', 'changes']);
        expect(at('obstacles.autoComplete')).toMatchObject({ control: 'group', optional: true });
    });

    it('describes a kind-switched group with the fields of each kind', () => {
        const completion = at('objectives.completion');
        expect(completion).toMatchObject({
            control: 'kindSwitch',
            discriminator: 'kind',
            shared: {},
            default: { kind: 'allObstacles' },
        });
        const kinds = completion.control === 'kindSwitch' ? completion.kinds : [];
        expect(kinds.map(({ kind, label, fields }) => [kind, label, Object.keys(fields)])).toEqual([
            ['allObstacles', 'Editor.Design.objectives.completion.Kind.allObstacles', []],
            ['ipTarget', 'Editor.Design.objectives.completion.Kind.ipTarget', ['target', 'required']],
            ['pickN', 'Editor.Design.objectives.completion.Kind.pickN', ['count']],
            ['eachPcAnyOne', 'Editor.Design.objectives.completion.Kind.eachPcAnyOne', []],
        ]);
        expect(at('objectives.completion.<pickN>.count')).toMatchObject({
            label: 'Editor.Design.objectives.completion.pickN.count.Label',
            control: 'number',
            min: 1,
        });
    });

    it('describes once the fields every kind shares, and the kind a value has when it names none', () => {
        const edgePoint = definitions.EdgePoint;
        expect(edgePoint).toMatchObject({ control: 'kindSwitch', defaultKind: 'good' });
        if (edgePoint.control !== 'kindSwitch') return;
        expect(Object.keys(edgePoint.shared)).toEqual(['name', 'playerText', 'gmTruth', 'restriction']);
        expect(edgePoint.kinds.map(({ kind, fields }) => [kind, Object.keys(fields)])).toEqual([
            ['good', []],
            ['dud', []],
            ['cursed', []],
            ['leaky', ['hiddenAp']],
        ]);
    });

    it('labels a library entry as the Edge Point it is, with the id only it has', () => {
        const entry = at('edgeLibrary');
        const item = entry.control === 'list' ? entry.item : entry;
        expect(item.control === 'kindSwitch' && Object.keys(item.shared)).toEqual([
            'id',
            'name',
            'playerText',
            'gmTruth',
            'restriction',
        ]);
        expect(at('edgeLibrary.name').label).toBe('Editor.EdgePoint.name.Label');
        expect(at('edgeLibrary.name')).toEqual(at('name', definitions.EdgePoint));
        expect(at('edgeLibrary.id').label).toBe('Editor.EdgePoint.id.Label');
    });

    it('describes results by degree as an entry for each degree', () => {
        expect(at('obstacles.results')).toMatchObject({
            control: 'byKey',
            default: {},
            keys: [
                { value: 'criticalSuccess', label: 'Degree.criticalSuccess' },
                { value: 'success', label: 'Degree.success' },
                { value: 'failure', label: 'Degree.failure' },
                { value: 'criticalFailure', label: 'Degree.criticalFailure' },
            ],
            value: { control: 'definition', name: 'Result' },
        });
    });

    it('describes a scaled number, a DC, a condition and an effect as shapes defined once', () => {
        expect(at('obstacles.ip')).toEqual({
            ...stem('Design.obstacles.ip'),
            control: 'definition',
            name: 'ScaledNumber',
            optional: false,
            starts: 'one',
        });
        expect(at('complications.ip')).toMatchObject({ control: 'definition', name: 'ScaledNumber', optional: true });
        expect(at('obstacles.options.dc')).toMatchObject({
            control: 'definition',
            name: 'Dc',
            default: { kind: 'level', adjustment: 'standard' },
        });
        expect(at('obstacles.closedWhen')).toMatchObject({ control: 'definition', name: 'Condition', optional: true });
        expect(at('timers.effects')).toMatchObject({
            control: 'list',
            item: { control: 'definition', name: 'Effect' },
        });
        expect(Object.keys(definitions).sort()).toEqual(
            ['CheckOption', 'Condition', 'Dc', 'EdgePoint', 'Effect', 'Result', 'ScaledNumber'].sort(),
        );
    });

    it('describes a shape that contains itself by naming it again', () => {
        expect(at('<not>.condition', definitions.Condition)).toMatchObject({
            control: 'definition',
            name: 'Condition',
        });
        expect(at('<all>.conditions', definitions.Condition)).toMatchObject({
            control: 'list',
            item: { control: 'definition', name: 'Condition' },
        });
    });

    it('describes a value with several forms as alternatives that the control of each tells apart', () => {
        expect(definitions.ScaledNumber).toMatchObject({
            control: 'oneOf',
            alternatives: [
                { label: 'Editor.ScaledNumber.As.number', field: { control: 'number', min: 0 } },
                { label: 'Editor.ScaledNumber.As.group', field: { control: 'group' } },
            ],
        });
        expect(at('<grantEdgePoint>.edgePoint', definitions.Effect)).toMatchObject({
            control: 'oneOf',
            alternatives: [
                {
                    label: 'Editor.Effect.grantEdgePoint.edgePoint.As.pointer',
                    field: { control: 'pointer', to: ['edgePoint'] },
                },
                { label: 'Editor.Effect.grantEdgePoint.edgePoint.As.definition', field: { name: 'EdgePoint' } },
            ],
        });
    });
});

// A second reading of the schema, through the JSON Schema it publishes, to hold the description to: every field an
// author can write must be described, as the same kind of value, and every id must be known for what it is.
type Json = Record<string, unknown>;
const ID_PATTERN = '^[A-Za-z0-9][A-Za-z0-9_-]*$';

function jsonSchemaFields(): string[] {
    const schema = designJsonSchema() as Json & { $defs: Record<string, Json> };
    const found: string[] = [];
    const typeOf = (node: Json): string => {
        if (typeof node.$ref === 'string') return typeOf(schema.$defs[node.$ref.split('/').pop() ?? '']);
        const [first] = ((node.oneOf ?? node.anyOf) as Json[] | undefined) ?? [];
        if (first) return typeOf(first);
        return node.type === 'integer' ? 'number' : String(node.type);
    };
    const walk = (node: Json, path: string): void => {
        if (typeof node.$ref === 'string') return void found.push(`${path} -> ${node.$ref.split('/').pop()}`);
        const options = (node.oneOf ?? node.anyOf) as Json[] | undefined;
        if (options) {
            for (const option of options) {
                const kind = (option.properties as Record<string, Json> | undefined)?.kind;
                const kinds = kind ? ((kind.enum as string[] | undefined) ?? [kind.const as string]) : undefined;
                if (kinds) for (const name of kinds) walk(option, `${path}<${name}>`);
                else walk(option, `${path}|${typeOf(option)}`);
            }
        } else if (node.type === 'object' && node.properties) {
            for (const [name, property] of Object.entries(node.properties as Record<string, Json>)) {
                walk(property, `${path}.${name}`);
            }
        } else if (node.type === 'object') walk(node.additionalProperties as Json, `${path}{}`);
        else if (node.type === 'array') walk(node.items as Json, `${path}[]`);
        else found.push(`${path} : ${typeOf(node)}${node.pattern === ID_PATTERN ? ' (id)' : ''}`);
    };
    walk(schema, 'Design');
    for (const [name, definition] of Object.entries(schema.$defs)) walk(definition, name);
    return found.sort();
}

const STRINGS = ['text', 'choice'];
const IDS = ['id', 'pointer', 'optionPointer'];

function describedFields({ root: design, definitions: named }: FieldDescription): string[] {
    const found: string[] = [];
    const typeOf = (field: Field): string => {
        if (field.control === 'definition') return typeOf(named[field.name]);
        if (field.control === 'number') return 'number';
        return [...STRINGS, ...IDS].includes(field.control) ? 'string' : 'object';
    };
    const walk = (field: Field, path: string): void => {
        switch (field.control) {
            case 'definition':
                return void found.push(`${path} -> ${field.name}`);
            case 'oneOf':
                return field.alternatives.forEach((alternative) =>
                    walk(alternative.field, `${path}|${typeOf(alternative.field)}`),
                );
            case 'kindSwitch':
                for (const { kind, fields } of field.kinds) {
                    found.push(`${path}<${kind}>.${field.discriminator} : string`);
                    for (const [name, inner] of Object.entries({ ...field.shared, ...fields })) {
                        walk(inner, `${path}<${kind}>.${name}`);
                    }
                }
                return;
            case 'group':
                return Object.entries(field.fields).forEach(([name, inner]) => walk(inner, `${path}.${name}`));
            case 'byKey':
                return walk(field.value, `${path}{}`);
            case 'list':
                return walk(field.item, `${path}[]`);
            case 'toggle':
                return void found.push(`${path} : boolean`);
            case 'constant':
                return void found.push(`${path} : ${typeof field.value}`);
            default:
                return void found.push(`${path} : ${typeOf(field)}${IDS.includes(field.control) ? ' (id)' : ''}`);
        }
    };
    walk(design, 'Design');
    for (const [name, definition] of Object.entries(named)) walk(definition, name);
    return found.sort();
}

describe('words taken from elsewhere for the values of a choice', () => {
    it('can only be given for a value the choice has, by the types', () => {
        const upOrDown = z.enum(['up', 'down']);
        expect(fieldMeta.get(withChoiceWords(upOrDown, { up: 'Words.up' }))).toEqual({
            choiceWords: { up: 'Words.up' },
        });
        // @ts-expect-error `sideways` is no value of the choice
        withChoiceWords(upOrDown, { sideways: 'Words.sideways' });
        kindUnion({ one: {}, other: {} }, { choiceWords: { one: 'Words.one' } });
        // @ts-expect-error `third` is no kind of the union
        kindUnion({ one: {}, other: {} }, { choiceWords: { third: 'Words.third' } });
    });
});

describe('the description and the JSON Schema', () => {
    it('describe the same fields, so that a field added to the schema cannot be left out of the editor', () => {
        expect(describedFields(description)).toEqual(jsonSchemaFields());
    });

    it('finds the fields at all: the comparison is not of two empty lists', () => {
        const fields = jsonSchemaFields();
        expect(fields.length).toBeGreaterThan(150);
        expect(fields).toContain('Design.obstacles[].id : string (id)');
        expect(fields).toContain('Effect<ip>.obstacle : string (id)');
        expect(fields).toContain('Design.obstacles[].options[] -> CheckOption');
        expect(fields).toContain('ScaledNumber|object.base : number');
    });
});

describe('fieldKeys', () => {
    const keys = fieldKeys(description);

    it('lists every label, and the words of every choice, kind and alternative, once', () => {
        expect(keys.required).toEqual(
            expect.arrayContaining([
                'Editor.Design.round.Label',
                'Editor.Design.obstacles.Label',
                'Editor.Design.obstacles.scope.Choice.individual',
                'Editor.Effect.Label',
                'Editor.Effect.Kind.jumpToBand',
                'Editor.Effect.jumpToBand.band.Label',
                'Editor.ScaledNumber.As.group',
                'Editor.EdgePoint.name.Label',
                'Degree.criticalFailure',
            ]),
        );
        expect(new Set(keys.required).size).toBe(keys.required.length);
    });

    it('lists a hint for every field as a key the language file may leave out', () => {
        expect(keys.optional).toContain('Editor.Design.obstacles.twists.Hint');
        expect(keys.optional).toHaveLength(keys.required.filter((key) => key.endsWith('.Label')).length);
    });

    // Foundry expands dotted keys into nested objects, so a key that is also the start of another cannot be stored.
    it('has no key that is the start of another', () => {
        const all = [...keys.required, ...keys.optional];
        const parents = new Set(
            all.flatMap((key) => key.split('.').map((_, depth, parts) => parts.slice(0, depth).join('.'))),
        );
        expect(all.filter((key) => parents.has(key))).toEqual([]);
    });
});
