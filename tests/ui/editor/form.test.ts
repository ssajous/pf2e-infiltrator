import { describe, expect, it } from 'vitest';
import { type FormNode, applyEdit, formAt, outlineOf } from '../../../src/rules/editing';
import { NO_PARTY } from '../../../src/rules/party';
import { type FieldView, allViews, fieldView, itemTitle, keyedTitle } from '../../../src/ui/editor/models/form';
import { elementLabels } from '../../../src/ui/element-labels';
import { contextOf, example, words } from './helpers';

const nodeAt = (path: string): FormNode => {
    const node = formAt(example, path);
    if (!node) throw new Error(`no form at ${path}`);
    return node;
};

const viewAt = (path: string, extra = {}): FieldView => fieldView(nodeAt(path), contextOf(extra));

/** The view at a path inside a view. */
function inside(view: FieldView, path: string): FieldView {
    const found = allViews(view).find((each) => each.path === path);
    if (!found) throw new Error(`no view at ${path}`);
    return found;
}

describe('fieldView', () => {
    it('words a field from the language file, with its hint when the file has one', () => {
        const view = viewAt('awareness.floor');
        expect(view).toMatchObject({ partial: 'choice', label: 'Floor', span: 1, removable: false });
        expect(view.hint).toMatch(/highest band/);
        expect(viewAt('awareness.failAt').hint).toBeUndefined();
    });

    it('draws a number with its bounds and step, and its value as text', () => {
        expect(viewAt('awareness.failAt')).toMatchObject({ partial: 'number', value: '16', min: 1, step: '1' });
    });

    it('offers the choices of a choice with the current one selected', () => {
        const view = viewAt('awareness.floor');
        if (view.partial !== 'choice') expect.fail(view.partial);
        expect(view.options.filter(({ selected }) => selected).map(({ value }) => value)).toEqual([
            example.awareness.floor,
        ]);
        expect(view.options.map(({ label }) => label)).toContain('Start of the highest band reached');
    });

    it("leaves a list pf2e words to pf2e's own words", () => {
        const view = inside(viewAt('obstacles.wharf-door'), 'obstacles.wharf-door.options.talk-past');
        const skill = allViews(view).find((each) => each.label === 'Skill' && each.partial === 'choice');
        if (skill?.partial !== 'choice') expect.fail('no skill choice');
        expect(skill.options.find(({ selected }) => selected)?.label).toBe('pf2e skill deception');
    });

    it('reuses words the module already has for a list it names elsewhere', () => {
        const pool = allViews(viewAt('timers.watch-sergeant')).find((each) => each.label === 'Pool');
        if (pool?.partial !== 'choice') expect.fail('no pool choice');
        expect(pool.options.map(({ label }) => label)).toEqual(['Visible AP', 'Hidden AP']);
    });

    it('draws text by its form, and a line of text across two columns', () => {
        expect(viewAt('obstacles.wharf-door.gmText')).toMatchObject({ partial: 'text', form: 'long', span: 2 });
        expect(viewAt('obstacles.wharf-door.name')).toMatchObject({ partial: 'text', form: 'line', required: true });
        expect(viewAt('obstacles.wharf-door.twists')).toMatchObject({ partial: 'text', form: 'rich' });
        expect(viewAt('obstacles.wharf-door.art')).toMatchObject({ partial: 'text', form: 'image' });
        expect(viewAt('obstacles.wharf-door.id')).toMatchObject({ partial: 'id', span: 2 });
        expect(viewAt('timers.watch-sergeant.startsWhen.threshold')).toMatchObject({ partial: 'pointer', span: 2 });
    });

    it('offers the elements a pointer can point at, and says so when it points at nothing', () => {
        const view = viewAt('timers.watch-sergeant.startsWhen.threshold');
        if (view.partial !== 'pointer') expect.fail(view.partial);
        expect(view.options.find(({ selected }) => selected)?.value).toBe('roused-1');
        expect(view.options.find(({ selected }) => selected)?.label).toBe('Roused, from 10 AP (roused-1)');
        const dangling = fieldView(
            { ...nodeAt('timers.watch-sergeant.startsWhen.threshold'), value: 'gone' } as FormNode,
            contextOf(),
        );
        if (dangling.partial !== 'pointer') expect.fail(dangling.partial);
        expect(dangling.options[0]).toEqual({ value: 'gone', label: 'gone (missing)', selected: true });
    });

    it('shows the number a DC resolves to for the party, or for level 1 without one', () => {
        const dc = viewAt('obstacles.wharf-door.options.slip-by.dc');
        expect(dc).toMatchObject({ partial: 'dc', resolved: 'DC 22 for a level 5 party' });
        const without = fieldView(
            nodeAt('obstacles.wharf-door.options.slip-by.dc'),
            contextOf({ party: NO_PARTY, partyFound: false }),
        );
        expect(without).toMatchObject({ resolved: 'DC 17 for a level 1 party (no party found)' });
    });

    it('draws a condition and an effect with their own widgets, nested as the description says', () => {
        const requirement = viewAt('obstacles.wharf-door.requirements.condition');
        expect(requirement).toMatchObject({ partial: 'condition' });
        const effects = viewAt('timers.watch-sergeant.effects');
        if (effects.partial !== 'list') expect.fail(effects.partial);
        expect(effects.items.map(({ field }) => field.partial)).toEqual(['effect', 'effect']);
        expect(effects.addKinds?.[0]).toMatchObject({ value: 'ap', label: 'Awareness Points', selected: true });
    });

    it('names items by their name, their id, their kind or their place', () => {
        const effects = nodeAt('timers.watch-sergeant.effects');
        if (effects.control !== 'list') expect.fail(effects.control);
        expect(itemTitle(effects.items[1], 1, words)).toBe('Encounter note');
        expect(itemTitle(nodeAt('obstacles.wharf-door'), 0, words)).toBe('The Wharf Door');
        expect(itemTitle(nodeAt('awareness.bands.uneasy.thresholds.uneasy-1'), 0, words)).toBe('uneasy-1');
    });

    it('calls a keyed item by its name as the design has it now, and an element as the navigation does', () => {
        const renamed = applyEdit(example, {
            kind: 'set',
            path: 'obstacles.wharf-door.name',
            whateverIsThere: true,
            value: 'The Doomed Gate',
        });
        if (!renamed.ok) expect.fail(JSON.stringify(renamed.errors));
        const labels = elementLabels(outlineOf(renamed.design), words);
        const at = (path: string) => formAt(renamed.design, path) as FormNode;
        expect(keyedTitle(at('obstacles.wharf-door'), labels, words)).toBe('The Doomed Gate');
        expect(keyedTitle(at('awareness.bands.uneasy.thresholds.uneasy-1'), labels, words)).toBe('Uneasy, from 4 AP');
    });

    it('lets an item go only while the list keeps its least number of items', () => {
        const bands = viewAt('awareness.bands.uneasy.thresholds');
        if (bands.partial !== 'list') expect.fail(bands.partial);
        expect(bands.items.map(({ removable, first, last }) => ({ removable, first, last }))).toEqual([
            { removable: true, first: true, last: false },
            { removable: true, first: false, last: true },
        ]);
        // A move is checked against the list, which its buttons name so that it can be looked up again.
        expect(bands.items[0]?.list).toBe('awareness.bands.uneasy.thresholds');
        expect(bands.items.map(({ upTo, downTo }) => [upTo, downTo])).toEqual([
            [-1, 1],
            [0, 2],
        ]);
    });

    it('draws a list the navigation shows as links to its elements', () => {
        const view = viewAt('awareness.bands', { navigated: new Set(['awareness.bands']) });
        expect(view).toMatchObject({ partial: 'links' });
        if (view.partial !== 'links') return;
        expect(view.links.map(({ path }) => path)).toEqual([
            'awareness.bands.calm',
            'awareness.bands.uneasy',
            'awareness.bands.roused',
        ]);
        expect(view.links[0]?.domId).toBe('editor-awareness.bands.calm');
    });

    it('marks an item the checker warns about', () => {
        const view = viewAt('awareness.bands.uneasy.thresholds', { warned: new Set(['uneasy-2']) });
        if (view.partial !== 'list') expect.fail(view.partial);
        expect(view.items.map(({ warned }) => warned)).toEqual([false, true]);
    });

    it('shows a refused value again with the reasons at its field', () => {
        const view = viewAt('awareness.failAt', {
            errors: new Map([['awareness.failAt', ['Too small: at least 1.']]]),
            attempts: new Map([['awareness.failAt', '0']]),
        });
        expect(view).toMatchObject({ value: '0', errors: ['Too small: at least 1.'] });
    });

    it('offers a value with several forms its forms, and lets an optional one that is there be cleared', () => {
        const objective = viewAt('objectives.reach-the-ledger');
        const scaled = allViews(objective).find((each) => each.partial === 'scaled-number');
        if (scaled?.partial !== 'scaled-number') expect.fail('no scaled number');
        expect(scaled.alternatives?.map(({ label }) => label)).toEqual(['Fixed', 'Scaled by party size']);
        expect(scaled.inner.bare).toBe(true);
        expect(viewAt('awareness.bands.uneasy.thresholds.uneasy-2.dcIncrease').removable).toBe(true);
    });
});

describe('fieldView of the other controls', () => {
    it('draws a toggle checked as it is set', () => {
        expect(viewAt('awareness.jump.offered')).toMatchObject({ partial: 'toggle', checked: true, span: 1 });
    });

    it('shows a constant and an id as they are, the id to be renamed rather than typed', () => {
        expect(viewAt('schemaVersion')).toMatchObject({ partial: 'constant', value: '1' });
        expect(viewAt('obstacles.wharf-door.id')).toMatchObject({ partial: 'id', value: 'wharf-door' });
    });

    it('offers to add an optional field that is left out, and draws results by degree with each degree', () => {
        const results = viewAt('obstacles.wharf-door.results');
        if (results.partial !== 'by-key') expect.fail(results.partial);
        expect(results.entries.map(({ label, partial }) => [label, partial])).toEqual([
            ['Critical success', 'absent'],
            ['Success', 'absent'],
            ['Failure', 'absent'],
            ['Critical failure', 'absent'],
        ]);
        expect(results.span).toBe(4);
        const timer = viewAt('opportunities.listen-at-the-stair.results');
        if (timer.partial !== 'by-key') expect.fail(timer.partial);
        expect(timer.entries.filter(({ partial }) => partial !== 'absent').every(({ removable }) => removable)).toBe(
            true,
        );
        expect(timer.entries.some(({ partial }) => partial !== 'absent')).toBe(true);
    });
});

describe('what the form saw', () => {
    it('hands every control and item the seen of its own node, and each item that of its list for a move', () => {
        const thresholds = viewAt('awareness.bands.uneasy.thresholds');
        if (thresholds.partial !== 'list') expect.fail(thresholds.partial);
        const list = nodeAt('awareness.bands.uneasy.thresholds');
        expect(thresholds.seen).toBe(list.seen);
        expect(thresholds.items.map(({ seen, listSeen }) => [seen, listSeen])).toEqual(
            ['uneasy-1', 'uneasy-2'].map((id) => [nodeAt(`awareness.bands.uneasy.thresholds.${id}`).seen, list.seen]),
        );
    });

    it('lets the rules refuse an edit made on the design as it was before a re-import replaced it', () => {
        const before = nodeAt('awareness.failAt');
        const reimported = { ...example, awareness: { ...example.awareness, failAt: 20 } };
        const edit = { kind: 'set' as const, path: 'awareness.failAt', value: 18, seen: before.seen };
        const result = applyEdit(reimported, edit);
        expect(result.ok ? 'made' : result.errors.map(({ code }) => code)).toEqual(['stale']);
    });
});
