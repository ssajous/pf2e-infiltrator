import { describe, expect, it } from 'vitest';
import { describeDesignFields, formAt } from '../../../src/rules/editing';
import { mainModel } from '../../../src/ui/editor/models/main';
import { OVERVIEW, namedOwners, navigationModel } from '../../../src/ui/editor/models/navigation';
import { contextOf, example, words } from './helpers';

function main(selected: string, errors = new Map<string, string[]>()) {
    const design = formAt(example, '');
    if (!design) throw new Error('no form of the design');
    const navigation = navigationModel({
        design,
        selected,
        context: { words, warned: new Set() },
        named: namedOwners(describeDesignFields()),
    });
    const context = contextOf({ navigated: navigation.navigated, errors });
    const node = selected === OVERVIEW ? undefined : formAt(example, selected);
    return mainModel({ selected, node, navigation, context });
}

describe('mainModel', () => {
    it('draws the overview from the fields no other part shows', () => {
        const model = main(OVERVIEW);
        expect(model.title).toBe('Overview and clock');
        expect(model.element).toBeUndefined();
        expect(model.fields.map(({ path }) => path)).toEqual([
            'schemaVersion',
            'round',
            'clock',
            'success',
            'howItWorks',
        ]);
    });

    it('draws a part with its elements as links', () => {
        const model = main('awareness');
        expect(model.title).toBe('Awareness');
        const [awareness] = model.fields;
        if (awareness.partial !== 'group') expect.fail(awareness.partial);
        expect(awareness.bare).toBe(true);
        expect(awareness.fields.find(({ path }) => path === 'awareness.bands')?.partial).toBe('links');
    });

    it('draws a selected element whole, named, and ready to be copied or deleted', () => {
        const model = main('obstacles.wharf-door');
        expect(model.title).toBe('The Wharf Door');
        expect(model.element).toEqual({ path: 'obstacles.wharf-door', warned: false });
        expect(model.fields[0].partial).toBe('group');
    });

    it('lists apart the reasons for a refusal that belong to no field drawn', () => {
        const errors = new Map([
            ['obstacles.wharf-door.name', ['needs a name']],
            ['obstacles.new-obstacle.name', ['elsewhere']],
        ]);
        expect(main('obstacles.wharf-door', errors).unplaced).toEqual(['elsewhere']);
    });
});
