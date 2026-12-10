import { describe, expect, it } from 'vitest';
import {
    type FormNode,
    type OutlineNode,
    blankDesign,
    formAt,
    outlineOf,
    pointerChoices,
} from '../../../src/rules/editing';
import { owned } from '../../../src/rules/fields/own-ids';
import { design as designOf, twoOptions } from '../helpers';
import { exampleDesign } from './helpers';

const example = exampleDesign();
const everyNode = (nodes: OutlineNode[]): OutlineNode[] => nodes.flatMap((node) => [node, ...everyNode(node.children)]);

/** What the form of a whole design shows as navigable: every list of elements, and every element in one. */
function navigable(node: FormNode | undefined): { lists: string[]; elements: string[] } {
    const found = { lists: [] as string[], elements: [] as string[] };
    const walk = (at: FormNode): void => {
        if (at.control === 'list' && at.keyed !== undefined && at.keyed !== 'option') {
            found.lists.push(at.path);
            found.elements.push(...at.items.map(({ path }) => path));
        }
        if (at.control === 'list') at.items.forEach(walk);
        if (at.control === 'group' || at.control === 'kindSwitch') Object.values(at.fields).forEach(walk);
    };
    if (node) walk(node);
    return found;
}

describe('outlineOf', () => {
    const outline = outlineOf(example);
    const nodes = everyNode(outline);

    it('has a part for every top-level field of the design but the schema version', () => {
        const whole = formAt(example);
        const fields = whole?.control === 'group' ? Object.values(whole.fields) : [];
        expect(outline.map(({ path, label }) => [path, label])).toEqual(
            fields.filter(({ control }) => control !== 'constant').map(({ path, label }) => [path, label]),
        );
        expect(outline.find(({ path }) => path === 'round')).toMatchObject({ control: 'text', children: [] });
        expect(outline.find(({ path }) => path === 'clock')).toMatchObject({ control: 'group', children: [] });
    });

    it('lists exactly the lists of elements and the elements that the form of the whole design shows', () => {
        // The same set in both. The order within each list is held by the test of kinds, ids and names below.
        const shown = navigable(formAt(example));
        const pathsOf = (wanted: (node: OutlineNode) => boolean) => nodes.filter(wanted).map(({ path }) => path);
        expect(pathsOf(({ elements }) => elements !== undefined).sort()).toEqual([...shown.lists].sort());
        expect(pathsOf(({ element }) => element !== undefined).sort()).toEqual([...shown.elements].sort());
        expect(shown.elements.length).toBeGreaterThan(30);
    });

    it('gives every element its kind, id and name, and every list the kind it holds', () => {
        const elements = owned(example).filter(({ owner }) => owner !== 'option');
        expect(nodes.flatMap(({ element }) => (element ? [element] : []))).toEqual(
            elements.map(({ owner, id, name, unnamed }) => ({ kind: owner, id, name, ...(unnamed && { unnamed }) })),
        );
        expect(outline.find(({ path }) => path === 'obstacles')).toMatchObject({
            control: 'list',
            elements: 'obstacle',
        });
    });

    it('nests the lists that are inside a part or an element: bands in awareness, thresholds in a band', () => {
        const awareness = outline.find(({ path }) => path === 'awareness');
        expect(awareness?.children.map(({ path, elements }) => [path, elements])).toEqual([
            ['awareness.bands', 'band'],
            ['awareness.reasons', 'reason'],
        ]);
        const [band] = awareness?.children[0].children ?? [];
        expect(band.children.map(({ path, elements }) => [path, elements])).toEqual([
            [`${band.path}.thresholds`, 'threshold'],
        ]);
        expect(band.children[0].children[0]).toMatchObject({ element: { kind: 'threshold' }, children: [] });
    });

    it('says which elements belong to another, by id and path, so that an objective can show its obstacles', () => {
        const objectives = outline.find(({ path }) => path === 'objectives')?.children ?? [];
        expect(objectives.map(({ groups }) => groups)).toEqual(
            example.objectives.map(({ obstacles }) => obstacles.map((id) => ({ id, path: `obstacles.${id}` }))),
        );
        expect(nodes.filter(({ groups }) => groups !== undefined)).toHaveLength(example.objectives.length);
    });

    it('gives an empty group, leaves out what points at nothing, and gives every element an id names', () => {
        const gate = { id: 'gate', name: 'Gate', scope: 'group' as const, ip: 1, options: twoOptions() };
        const odd = designOf({
            objectives: [
                { id: 'empty', name: 'Empty', obstacles: [] },
                { id: 'in', name: 'In', obstacles: ['gate', 'gone'] },
            ],
            obstacles: [gate, gate],
        });
        const objectives = outlineOf(odd).find(({ path }) => path === 'objectives')?.children ?? [];
        expect(objectives.map(({ groups }) => groups)).toEqual([
            [],
            [
                { id: 'gate', path: 'obstacles.#0' },
                { id: 'gate', path: 'obstacles.#1' },
            ],
        ]);
    });

    it('names an element by its position when another in its list has the same id, as the form does', () => {
        const gate = { id: 'gate', name: 'Gate', scope: 'group' as const, ip: 1, options: twoOptions() };
        const twice = designOf({ obstacles: [gate, gate] });
        const obstacles = outlineOf(twice).find(({ path }) => path === 'obstacles');
        expect(obstacles?.children.map(({ path }) => path)).toEqual(['obstacles.#0', 'obstacles.#1']);
    });

    // A threshold has no name. What tells one from another is the band it is in and where it starts, which the
    // rules give as data for the interface to word.
    it('says of an element with no name what it sits in and what marks it, for the outline and for a pointer', () => {
        const banded = designOf({
            awareness: {
                failAt: 20,
                bands: [
                    { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
                    {
                        id: 'roused',
                        name: 'Roused',
                        thresholds: [
                            { id: 'r1', from: 6 },
                            { id: 'r2', from: 9 },
                        ],
                    },
                ],
            },
            timers: [{ id: 'bell', name: 'Bell', rounds: 1, startsWhen: { threshold: 'r2' } }],
            preparation: { extraDays: [{ id: 'second-day' }] },
        });
        const elements = everyNode(outlineOf(banded)).flatMap(({ element }) => (element ? [element] : []));
        expect(elements.filter(({ kind }) => kind === 'threshold')).toEqual([
            { kind: 'threshold', id: 'calm-0', name: 'calm-0', unnamed: { within: 'Calm', mark: 0 } },
            { kind: 'threshold', id: 'r1', name: 'r1', unnamed: { within: 'Roused', mark: 6 } },
            { kind: 'threshold', id: 'r2', name: 'r2', unnamed: { within: 'Roused', mark: 9 } },
        ]);
        expect(elements.find(({ kind }) => kind === 'band')).toEqual({ kind: 'band', id: 'calm', name: 'Calm' });
        expect(elements.find(({ kind }) => kind === 'extraDay')).toEqual({
            kind: 'extraDay',
            id: 'second-day',
            name: 'second-day',
            unnamed: {},
        });
        expect(pointerChoices(banded, 'timers.bell.startsWhen.threshold')).toEqual([
            { id: 'calm-0', name: 'calm-0', owner: 'threshold', unnamed: { within: 'Calm', mark: 0 } },
            { id: 'r1', name: 'r1', owner: 'threshold', unnamed: { within: 'Roused', mark: 6 } },
            { id: 'r2', name: 'r2', owner: 'threshold', unnamed: { within: 'Roused', mark: 9 } },
        ]);
    });

    it('has the parts and empty lists of a blank design', () => {
        const blank = outlineOf(blankDesign());
        expect(blank.find(({ path }) => path === 'obstacles')).toMatchObject({ elements: 'obstacle', children: [] });
        expect(everyNode(blank).filter(({ element }) => element !== undefined)).toEqual([]);
    });
});
