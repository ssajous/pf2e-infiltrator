import { describe, expect, it } from 'vitest';
import { describeDesignFields, outlineOf } from '../../../src/rules/editing';
import type { Design } from '../../../src/rules/schema/design';
import { warnedIds, warningLinks } from '../../../src/ui/editor/models/checker';
import { type NavigationModel, OVERVIEW, namedOwners, navigationModel } from '../../../src/ui/editor/models/navigation';
import { example, words } from './helpers';

const description = describeDesignFields();

const navigation = (selected = OVERVIEW, warned: string[] = [], design: Design = example): NavigationModel =>
    navigationModel({
        outline: outlineOf(design),
        selected,
        words,
        warned: new Set(warned),
        named: namedOwners(description),
        domId: (path) => `editor-${path}`,
    });

const partAt = (model: NavigationModel, path: string) => model.parts.find((part) => part.path === path);

describe('namedOwners', () => {
    it('names the elements that have a name or label, and not those made from their kind', () => {
        const named = namedOwners(description);
        expect([...named]).toEqual(expect.arrayContaining(['obstacle', 'band', 'flag', 'reason', 'edgePoint']));
        expect(named.has('threshold')).toBe(false);
        expect(named.has('extraDay')).toBe(false);
        expect(named.has('option')).toBe(false);
    });
});

describe('navigationModel', () => {
    it('has the overview first, then a part for each field that holds elements, in the order of the schema', () => {
        expect(navigation().parts.map(({ path }) => path)).toEqual([
            OVERVIEW,
            'startOptions',
            'flags',
            'awareness',
            'objectives',
            'obstacles',
            'complications',
            'opportunities',
            'timers',
            'edgeLibrary',
            'preparation',
        ]);
        expect(navigation().overview).toEqual(['round', 'clock', 'success', 'howItWorks']);
    });

    it('gives each part an id of its own, for the focus to come back to its title', () => {
        const ids = navigation().parts.map(({ domId }) => domId);
        expect(new Set(ids).size).toBe(ids.length);
        expect(partAt(navigation(), 'obstacles')?.domId).toBe('editor-obstacles');
    });

    it('lists the elements of each list a part holds, under a heading when it holds more than one', () => {
        const awareness = partAt(navigation(), 'awareness');
        expect(awareness?.headed).toBe(true);
        expect(awareness?.lists.map(({ path, label, domId }) => [path, label, domId])).toEqual([
            ['awareness.bands', 'Bands', 'editor-awareness.bands'],
            ['awareness.reasons', 'AP reasons', 'editor-awareness.reasons'],
        ]);
        expect(
            awareness?.lists[0].items.map(({ title, upTo, downTo, first, last, list }) => [
                title,
                upTo,
                downTo,
                first,
                last,
                list,
            ]),
        ).toEqual([
            ['Calm', 0, 1, true, false, 'awareness.bands'],
            ['Uneasy', 0, 2, false, false, 'awareness.bands'],
            ['Roused', 1, 2, false, true, 'awareness.bands'],
        ]);
        expect(partAt(navigation(), 'timers')?.headed).toBe(false);
    });

    it("draws each objective's obstacles under it, in its order, and leaves out of the obstacle list those it holds", () => {
        const model = navigation();
        const [getInside, reachTheLedger] = partAt(model, 'objectives')?.lists[0].items ?? [];
        expect(getInside.grouped.map(({ path }) => path)).toEqual([
            'obstacles.wharf-door',
            'obstacles.roof-skylight',
            'obstacles.coal-chute',
        ]);
        expect(reachTheLedger.grouped).toHaveLength(4);
        expect(partAt(model, 'obstacles')?.lists[0].items).toEqual([]);
    });

    it('keeps an obstacle that no objective holds in its own list', () => {
        const design = {
            ...example,
            objectives: example.objectives.map((objective) => ({
                ...objective,
                obstacles: objective.obstacles.slice(1),
            })),
        };
        const obstacles = partAt(navigation(OVERVIEW, [], design), 'obstacles')?.lists[0].items ?? [];
        expect(obstacles.map(({ path }) => path)).toEqual(['obstacles.wharf-door', 'obstacles.night-clerks']);
        // The two obstacles between them are drawn under their objective: a move goes past them, to the neighbour.
        expect(obstacles.map(({ upTo, downTo }) => [upTo, downTo])).toEqual([
            [0, 3],
            [0, 3],
        ]);
    });

    it('draws an obstacle that two objectives hold under both, with ids of its own in each place', () => {
        const design = {
            ...example,
            objectives: example.objectives.map((objective, index) =>
                index === 1 ? { ...objective, obstacles: ['coal-chute', ...objective.obstacles] } : objective,
            ),
        };
        const [getInside, reachTheLedger] =
            partAt(navigation(OVERVIEW, [], design), 'objectives')?.lists[0].items ?? [];
        const underFirst = getInside.grouped.find(({ path }) => path === 'obstacles.coal-chute');
        const underSecond = reachTheLedger.grouped.find(({ path }) => path === 'obstacles.coal-chute');
        expect(underFirst && underSecond).toBeTruthy();
        expect(underFirst?.domId).not.toBe(underSecond?.domId);
        expect(reachTheLedger.grouped[0].path).toBe('obstacles.coal-chute');
    });

    it('leaves out an obstacle id an objective holds that no obstacle has', () => {
        const design = {
            ...example,
            objectives: example.objectives.map((objective, index) =>
                index === 0 ? { ...objective, obstacles: ['nowhere', ...objective.obstacles] } : objective,
            ),
        };
        const [getInside] = partAt(navigation(OVERVIEW, [], design), 'objectives')?.lists[0].items ?? [];
        expect(getInside.grouped.map(({ path }) => path)).toEqual([
            'obstacles.wharf-door',
            'obstacles.roof-skylight',
            'obstacles.coal-chute',
        ]);
    });

    it('asks a name for a new element only where the element has one', () => {
        const lists = navigation().parts.flatMap(({ lists }) => lists);
        expect(lists.find(({ path }) => path === 'obstacles')?.named).toBe(true);
        expect(lists.find(({ path }) => path === 'preparation.extraDays')?.named).toBe(false);
    });

    it('marks the selected element, under its objective too, and its part', () => {
        const model = navigation('obstacles.coal-chute');
        expect(model.selectedPart).toBe('objectives');
        const [getInside] = partAt(model, 'objectives')?.lists[0].items ?? [];
        expect(getInside.grouped.filter(({ selected }) => selected).map(({ path }) => path)).toEqual([
            'obstacles.coal-chute',
        ]);
        expect(navigation('awareness').selectedPart).toBe('awareness');
    });

    it('knows every part and element it shows, which the selection must be one of', () => {
        const { shown } = navigation();
        expect(shown.has(OVERVIEW)).toBe(true);
        expect(shown.has('awareness.bands.uneasy')).toBe(true);
        expect(shown.has('obstacles.coal-chute')).toBe(true);
        expect(shown.has('awareness.bands.uneasy.thresholds.uneasy-1')).toBe(false);
    });

    it('marks an element the checker warns about, also for an element inside it, and its part', () => {
        const model = navigation(OVERVIEW, ['uneasy-2']);
        const awareness = partAt(model, 'awareness');
        expect(awareness?.warned).toBe(true);
        expect(awareness?.lists[0].items.map(({ warned }) => warned)).toEqual([false, true, false]);
        expect(model.holderOf.get('uneasy-2')).toBe('awareness.bands.uneasy');
        expect(model.holderOf.get('coal-chute')).toBe('obstacles.coal-chute');
    });
});

describe('warningLinks', () => {
    it('links each warning to the element that holds what it is about, when the navigation lists one', () => {
        const warnings = [
            { elementId: 'uneasy-2', message: 'drops' },
            { elementId: 'nowhere', message: 'lost' },
        ];
        expect(warningLinks(warnings, navigation(), (index) => `warning-${index}`)).toEqual([
            { domId: 'warning-0', message: 'drops', path: 'awareness.bands.uneasy' },
            { domId: 'warning-1', message: 'lost' },
        ]);
        expect(warnedIds(warnings)).toEqual(new Set(['uneasy-2', 'nowhere']));
    });
});
