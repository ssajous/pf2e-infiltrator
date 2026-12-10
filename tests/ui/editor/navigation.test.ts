import { describe, expect, it } from 'vitest';
import { describeDesignFields, formAt } from '../../../src/rules/editing';
import { warnedIds, warningLinks } from '../../../src/ui/editor/models/checker';
import { OVERVIEW, namedOwners, navigationModel } from '../../../src/ui/editor/models/navigation';
import { example, words } from './helpers';

const named = namedOwners(describeDesignFields());

const navigation = (selected = OVERVIEW, warned: string[] = []) => {
    const design = formAt(example, '');
    if (!design) throw new Error('no form of the design');
    return navigationModel({ design, selected, context: { words, warned: new Set(warned) }, named });
};

describe('namedOwners', () => {
    it('names the elements that have a name or label, and not those made from their kind', () => {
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
    });

    it('puts every field that holds no elements in the overview', () => {
        expect(navigation().overview.map(({ path }) => path)).toEqual([
            'schemaVersion',
            'round',
            'clock',
            'success',
            'howItWorks',
        ]);
    });

    it('lists the elements of each list a part holds, which the main column then shows as links', () => {
        const model = navigation();
        const awareness = model.parts.find(({ path }) => path === 'awareness');
        expect(awareness?.lists.map(({ path, label }) => [path, label])).toEqual([
            ['awareness.bands', 'Bands'],
            ['awareness.reasons', 'AP reasons'],
        ]);
        expect(awareness?.lists[0].items.map(({ title, first, last }) => [title, first, last])).toEqual([
            ['Calm', true, false],
            ['Uneasy', false, false],
            ['Roused', false, true],
        ]);
        expect(model.navigated).toEqual(
            new Set([
                'startOptions',
                'flags',
                'awareness.bands',
                'awareness.reasons',
                'objectives',
                'obstacles',
                'complications',
                'opportunities',
                'timers',
                'edgeLibrary',
                'preparation.extraDays',
                'preparation.activities',
            ]),
        );
    });

    it('asks a name for a new element only where the element has one', () => {
        const lists = navigation().parts.flatMap(({ lists }) => lists);
        expect(lists.find(({ path }) => path === 'obstacles')?.named).toBe(true);
        expect(lists.find(({ path }) => path === 'preparation.extraDays')?.named).toBe(false);
    });

    it('marks the selected element and its part', () => {
        const model = navigation('obstacles.coal-chute');
        expect(model.selectedPart).toBe('obstacles');
        expect(model.selectedElement).toBe(true);
        const obstacles = model.parts.find(({ path }) => path === 'obstacles');
        expect(obstacles?.selected).toBe(true);
        expect(obstacles?.lists[0].items.filter(({ selected }) => selected).map(({ path }) => path)).toEqual([
            'obstacles.coal-chute',
        ]);
        expect(navigation('awareness')).toMatchObject({ selectedPart: 'awareness', selectedElement: false });
    });

    it('marks an element the checker warns about, also for an id inside it, and its part', () => {
        const model = navigation(OVERVIEW, ['uneasy-2']);
        const awareness = model.parts.find(({ path }) => path === 'awareness');
        expect(awareness?.warned).toBe(true);
        expect(awareness?.lists[0].items.map(({ warned }) => warned)).toEqual([false, true, false]);
        expect(model.holderOf.get('uneasy-2')).toBe('awareness.bands.uneasy');
        expect(model.holderOf.get('talk-past')).toBe('obstacles.wharf-door');
    });
});

describe('warningLinks', () => {
    it('links each warning to the element that holds what it is about, when the navigation lists one', () => {
        const warnings = [
            { elementId: 'uneasy-2', message: 'drops' },
            { elementId: 'nowhere', message: 'lost' },
        ];
        expect(warningLinks(warnings, navigation())).toEqual([
            { message: 'drops', path: 'awareness.bands.uneasy' },
            { message: 'lost' },
        ]);
        expect(warnedIds(warnings)).toEqual(new Set(['uneasy-2', 'nowhere']));
    });
});
