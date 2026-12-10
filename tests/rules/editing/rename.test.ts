import { describe, expect, it } from 'vitest';
import { checkDesign } from '../../../src/rules/checker';
import { type Field, blankDesign, describeDesignFields, elementPath, fieldPathOf } from '../../../src/rules/editing';
import { visitFields } from '../../../src/rules/fields/walk';
import { owned } from '../../../src/rules/fields/own-ids';
import { references } from '../../../src/rules/fields/references';
import { elementIds } from '../../../src/rules/elements';
import { ELEMENT_KINDS } from '../../../src/rules/schema/field-meta';
import type { Design } from '../../../src/rules/schema/design';
import { edit, edited, exampleDesign } from './helpers';

const { root, definitions } = describeDesignFields();

/** Every pointer field of the description: where the schema says an id points at another element or at an option. */
function pointerSites(): { site: string; field: Field }[] {
    const sites: { site: string; field: Field }[] = [];
    const walk = (field: Field, site: string): void => {
        switch (field.control) {
            case 'pointer':
            case 'optionPointer':
                return void sites.push({ site, field });
            case 'list':
                return walk(field.item, `${site}[]`);
            case 'byKey':
                return walk(field.value, `${site}{}`);
            case 'oneOf':
                return field.alternatives.forEach((alternative) => walk(alternative.field, site));
            case 'group':
                return Object.entries(field.fields).forEach(([name, inner]) => walk(inner, `${site}.${name}`));
            case 'kindSwitch':
                Object.entries(field.shared).forEach(([name, inner]) => walk(inner, `${site}.${name}`));
                for (const { kind, fields } of field.kinds) {
                    Object.entries(fields).forEach(([name, inner]) => walk(inner, `${site}<${kind}>.${name}`));
                }
        }
    };
    walk(root, 'Design');
    for (const [name, definition] of Object.entries(definitions)) walk(definition, name);
    return sites;
}

// One of everything: a design in which every kind of element exists and every pointer site holds a pointer, built
// with the editor's own edits so that it is also what an author can reach.
const add = (path: string, text = '', as?: string) => ({ kind: 'add' as const, path, text, as });
const to = (path: string, kind: string, text = '') => ({ kind: 'switch' as const, path, to: kind, text });
const set = (path: string, value: unknown) => ({ kind: 'set' as const, path, value });

function everything(): Design {
    const elements = edited(
        blankDesign(),
        add('flags', 'Flag'),
        add('awareness.bands', 'Band'),
        add('objectives', 'Objective'),
        add('obstacles', 'Obstacle'),
        add('complications', 'Complication'),
        add('complications.complication.options'),
        add('opportunities', 'Opportunity'),
        add('opportunities.opportunity.options'),
        add('timers', 'Timer'),
        add('edgeLibrary', 'Edge'),
        add('preparation.extraDays'),
        add('preparation.activities', 'Activity'),
        add('preparation.activities.activity.options'),
        add('startOptions', 'Start'),
        add('awareness.reasons', 'Reason'),
    );
    const effects = 'timers.timer.effects';
    const conditions = 'obstacles.obstacle.requirements.condition';
    const kindsOf = (name: string) => {
        const definition = definitions[name];
        return definition.control === 'kindSwitch' ? definition.kinds.map(({ kind }) => kind) : [];
    };
    return edited(
        elements,
        add('startOptions.start.setFlags'),
        add('startOptions.start.skipObjectives'),
        add('objectives.objective.obstacles'),
        to('objectives.objective.completion', 'ipTarget'),
        add('objectives.objective.completion.required'),
        add('timers.timer.startsWhen'),
        add('edgeLibrary.edge.restriction', 'Only here'),
        add('edgeLibrary.edge.restriction.targets'),
        ...['thresholdFirstReached', 'thresholdEveryTime', 'criticalFailure'].map((kind) =>
            add('complications.complication.triggers', '', kind),
        ),
        add('complications.complication.triggers.2.option'),
        // Every kind of effect, and an Edge Point written out in place with a target of its own.
        ...kindsOf('Effect').map((kind) => add(effects, 'Note', kind)),
        add(effects, 'Note', 'grantEdgePoint'),
        to(`${effects}.${kindsOf('Effect').length}.edgePoint`, 'definition', 'Rope'),
        add(`${effects}.${kindsOf('Effect').length}.edgePoint.restriction`, 'Walls'),
        add(`${effects}.${kindsOf('Effect').length}.edgePoint.restriction.targets`),
        // Every kind of condition, side by side under one `all`.
        add(conditions),
        ...kindsOf('Condition').map((kind) => add(`${conditions}.conditions`, '', kind)),
    );
}

describe('a design with one of everything', () => {
    const design = everything();

    it('has every kind of element, found by walking it and by the list of elements alike', () => {
        const walked = Object.fromEntries(
            ELEMENT_KINDS.map((kind) => [
                kind,
                owned(design)
                    .filter(({ owner }) => owner === kind)
                    .map(({ id }) => id),
            ]),
        );
        expect(walked).toEqual(elementIds(design));
        expect(Object.values(walked).every((ids) => ids.length > 0)).toBe(true);
    });

    it('holds a pointer at every pointer site of the schema, so that the tests below miss none', () => {
        const held = new Set<Field>();
        visitFields(describeDesignFields(), design, ({ shape }) => held.add(shape));
        expect(pointerSites().length).toBeGreaterThan(20);
        expect(
            pointerSites()
                .filter(({ field }) => !held.has(field))
                .map(({ site }) => site),
        ).toEqual([]);
        expect(checkDesign(design).filter(({ code }) => code.startsWith('unknown'))).toEqual([]);
    });
});

describe('rename updates every pointer', () => {
    const design = everything();
    const pointers = references(design);
    const unknown = (after: Design) => checkDesign(after).filter(({ code }) => code.startsWith('unknown'));

    // One test for every pointer the design holds, which is at least one for every pointer site of the schema.
    it.each(pointers.map((pointer) => [pointer.path.join('.'), pointer] as const))(
        'at %s, when the element it points at is renamed',
        (_where, pointer) => {
            const target = elementPath(design, pointer.id);
            if (target === undefined) expect.fail(`nothing has the id ${pointer.id}`);
            const result = edit(design, { kind: 'rename', path: target, id: 'renamed' });
            if (!result.ok) expect.fail(JSON.stringify(result.errors));
            const after = references(result.design).find(({ path }) => path.join('.') === pointer.path.join('.'));
            expect(after?.id).toBe('renamed');
            expect(references(result.design).filter(({ id }) => id === pointer.id)).toEqual([]);
            expect(unknown(result.design)).toEqual([]);
        },
    );

    const narrowed = pointers.filter(({ option }) => option !== undefined);

    it.each(narrowed.map((pointer) => [pointer.optionPath?.join('.'), pointer] as const))(
        'at %s, when the check option it names is renamed',
        (_where, pointer) => {
            const option = owned(design).find(
                ({ owner, id, element }) => owner === 'option' && id === pointer.option && element === pointer.id,
            );
            if (!option) expect.fail(`${pointer.id} has no option ${pointer.option}`);
            const path = fieldPathOf(design, option.path);
            const result = edit(design, { kind: 'rename', path, id: 'renamed' });
            if (!result.ok) expect.fail(JSON.stringify(result.errors));
            const after = references(result.design).find(({ path: at }) => at.join('.') === pointer.path.join('.'));
            expect(after?.option).toBe('renamed');
            expect(unknown(result.design)).toEqual([]);
        },
    );

    it('leaves alone an option of the same id that belongs to another element', () => {
        const example = exampleDesign();
        const [first, second] = example.obstacles;
        const shared = edited(
            example,
            { kind: 'rename', path: `obstacles.${first.id}.options.${first.options[0].id}`, id: 'same' },
            { kind: 'rename', path: `obstacles.${second.id}.options.${second.options[0].id}`, id: 'same' },
            add(`obstacles.${first.id}.closedWhen`),
            to(`obstacles.${first.id}.closedWhen`, 'successOnOption'),
            set(`obstacles.${first.id}.closedWhen.element`, second.id),
            set(`obstacles.${first.id}.closedWhen.option`, 'same'),
        );
        const renamed = edited(shared, { kind: 'rename', path: `obstacles.${first.id}.options.same`, id: 'other' });
        expect(renamed.obstacles[0].closedWhen).toEqual({
            kind: 'successOnOption',
            element: second.id,
            option: 'same',
        });
    });
});
