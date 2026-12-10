import { describe, expect, it } from 'vitest';
import { describeDesignFields, formAt, outlineOf } from '../../../src/rules/editing';
import { mainModel } from '../../../src/ui/editor/models/main';
import { OVERVIEW, groupingKinds, namedOwners, navigationModel } from '../../../src/ui/editor/models/navigation';
import { contextOf, example, words } from './helpers';

function main(selected: string, errors = new Map<string, string[]>()) {
    const description = describeDesignFields();
    const navigation = navigationModel({
        outline: outlineOf(example),
        selected,
        words,
        warned: new Set(),
        named: namedOwners(description),
        grouping: groupingKinds(description),
        domId: (path) => `editor-${path}`,
    });
    const context = contextOf({ navigated: navigation.navigated, errors });
    const paths = selected === OVERVIEW ? navigation.overview : [selected];
    const nodes = paths.flatMap((path) => formAt(example, path) ?? []);
    return mainModel({ selected, nodes, navigation, context });
}

describe('mainModel', () => {
    it('draws the overview from the fields no other part shows', () => {
        const model = main(OVERVIEW);
        expect(model.title).toBe('Overview and clock');
        expect(model.element).toBeUndefined();
        expect(model.fields.map(({ path }) => path)).toEqual(['round', 'clock', 'success', 'howItWorks']);
    });

    it('draws a part with its elements as links', () => {
        const model = main('awareness');
        expect(model.title).toBe('Awareness');
        const [awareness] = model.fields;
        if (awareness.partial !== 'group') expect.fail(awareness.partial);
        expect(awareness.bare).toBe(true);
        expect(awareness.fields.find(({ path }) => path === 'awareness.bands')?.partial).toBe('links');
    });

    it('draws a selected element whole, named, and ready to be copied or deleted with what the form saw', () => {
        const model = main('obstacles.wharf-door');
        expect(model.title).toBe('The Wharf Door');
        expect(model.element).toEqual({
            path: 'obstacles.wharf-door',
            seen: formAt(example, 'obstacles.wharf-door')?.seen,
            warned: false,
            domId: 'editor-obstacles.wharf-door',
        });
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
