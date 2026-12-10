import { describe, expect, it } from 'vitest';
import {
    type Choice,
    type Edit,
    type FormNode,
    blankDesign,
    describeDesignFields,
    formAt,
} from '../../../src/rules/editing';
import { locate } from '../../../src/rules/editing/paths';
import type { Design } from '../../../src/rules/schema/design';
import { edit, exampleDesign } from './helpers';

type Plain = Record<string, unknown>;

const same = (one: unknown, other: unknown): boolean => JSON.stringify(one) === JSON.stringify(other);
const isPlain = (value: unknown): value is Plain =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
const wordsOf = (want: unknown): string => {
    const named = isPlain(want)
        ? [want.name, want.label, want.text].find((words) => typeof words === 'string')
        : undefined;
    return typeof named === 'string' ? named : 'New';
};
const kindOf = (want: unknown): string | undefined =>
    isPlain(want) && typeof want.kind === 'string' ? want.kind : undefined;

/** The alternative a wanted value is written in, by the type of the value. */
function alternativeOf(alternatives: Choice[], want: unknown): string | undefined {
    const controls = alternatives.map(({ value }) => value);
    if (typeof want === 'number') return controls.find((control) => control === 'number');
    if (typeof want === 'string') return controls.find((control) => control === 'pointer' || control === 'text');
    return controls.find((control) => ['group', 'definition', 'kindSwitch'].includes(control));
}

/**
 * Builds a design the way an author would in the editor: by walking the form and making one edit at a time. It only
 * ever sets single values, and reaches everything else by adding, switching, renaming and removing.
 */
class Builder {
    design = blankDesign();
    readonly made: Edit[] = [];

    private apply(change: Edit): string | undefined {
        const result = edit(this.design, change);
        if (!result.ok) return undefined;
        this.design = result.design;
        this.made.push(change);
        return result.path;
    }

    private valueAt(path: string): unknown {
        return locate(describeDesignFields(), this.design, path)?.value;
    }

    private form(path: string): FormNode {
        const node = formAt(this.design, path);
        if (!node) expect.fail(`the design has nothing at ${path}`);
        return node;
    }

    /** Brings the value at a path to what is wanted. What cannot be done yet is left for a later pass. */
    settle(path: string, want: unknown): void {
        if (same(this.valueAt(path), want)) return;
        if (want === undefined) return void this.apply({ kind: 'remove', path });
        if (this.valueAt(path) === undefined) {
            if (this.apply({ kind: 'add', path, text: wordsOf(want), as: kindOf(want) }) === undefined) return;
        }
        let node = this.form(path);
        const alternative = node.alternatives && alternativeOf(node.alternatives, want);
        if (alternative !== undefined && alternative !== node.alternative) {
            if (this.apply({ kind: 'switch', path, to: alternative, text: wordsOf(want) }) === undefined) return;
            node = this.form(path);
        }
        if (node.control === 'kindSwitch' && kindOf(want) !== node.kind) {
            if (this.apply({ kind: 'switch', path, to: kindOf(want) ?? '', text: wordsOf(want) }) === undefined) return;
            node = this.form(path);
        }
        switch (node.control) {
            case 'group':
            case 'kindSwitch':
                for (const name of Object.keys(node.fields)) this.settle(node.fields[name].path, (want as Plain)[name]);
                return;
            case 'byKey':
                for (const key of Object.keys(node.entries)) this.settle(node.entries[key].path, (want as Plain)[key]);
                return;
            case 'list':
                return this.settleList(path, want as unknown[]);
            case 'constant':
            case 'id':
            case 'absent':
                return;
            default:
                this.apply({ kind: 'set', path, value: want, seen: node.seen });
        }
    }

    private items(path: string): FormNode[] {
        const node = this.form(path);
        return node.control === 'list' ? node.items : [];
    }

    private settleList(path: string, want: unknown[]): void {
        const keyed = this.form(path).control === 'list' && 'keyed' in this.form(path);
        for (const [position, item] of want.entries()) {
            if (position >= this.items(path).length) {
                if (this.apply({ kind: 'add', path, text: wordsOf(item), as: kindOf(item) }) === undefined) return;
            }
            let at = this.items(path)[position].path;
            if (keyed && isPlain(item) && !at.endsWith(`.${String(item.id)}`)) {
                const renamed = this.apply({ kind: 'rename', path: at, id: String(item.id) });
                if (renamed === undefined) return;
                at = renamed;
            }
            this.settle(at, item);
        }
        while (this.items(path).length > want.length) {
            if (this.apply({ kind: 'remove', path: this.items(path).at(-1)?.path ?? '' }) === undefined) return;
        }
    }

    build(target: Design, passes = 4): Design {
        for (let pass = 0; pass < passes && !same(this.design, target); pass += 1) this.settle('', target);
        return this.design;
    }
}

describe('building the example design from a blank one', () => {
    const example = exampleDesign();
    const builder = new Builder();
    const built = builder.build(example);

    it('ends with a design equal to the example, using only edits', () => {
        expect(built).toEqual(example);
    });

    it('only ever sets one plain value at a time, and uses every other kind of edit to get there', () => {
        const sets = builder.made.filter((change) => change.kind === 'set');
        expect(sets.every((change) => change.kind === 'set' && typeof change.value !== 'object')).toBe(true);
        expect(new Set(builder.made.map(({ kind }) => kind))).toEqual(new Set(['set', 'add', 'switch', 'rename']));
        expect(builder.made.length).toBeGreaterThan(300);
    });

    it('can take the example apart again, down to the blank design', () => {
        const emptied = new Builder();
        emptied.design = example;
        expect(emptied.build(blankDesign())).toEqual(blankDesign());
        expect(emptied.made.map(({ kind }) => kind)).toContain('remove');
    });
});
