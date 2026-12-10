import { describeDesignFields } from '../fields';
import type { Field, FieldDescription } from '../fields/description';
import { type Owned, type Unnamed, ownedIn } from '../fields/own-ids';
import { fieldsOf, shapeOf } from '../fields/walk';
import type { Design } from '../schema/design';
import type { ElementKind } from '../schema/field-meta';
import { type FieldPath, joinPath, pathOf, segmentsOf } from './paths';

type Plain = Record<string, unknown>;

/**
 * One line of the editor's navigation: a part of the design, a list of elements in it, or an element. `path` is
 * what `formAt` takes to give its form.
 */
export interface OutlineNode {
    path: FieldPath;
    /** The language key of the field's label. For an element, that of the list it is in. */
    label: string;
    /** What `formAt` would give there: a single value, a group, a list and so on. */
    control: Field['control'];
    /** For a list of elements: the kind of element it holds, which `add` makes more of. */
    elements?: ElementKind;
    /** For an element: what it is, and what to call it. */
    element?: { kind: ElementKind; id: string; name: string; unnamed?: Unnamed };
    /**
     * For an element that others belong to (an objective and its obstacles): those elements, in its own order, by
     * id and by path. There even when it is empty. An id that names nothing is left out, and an id that two
     * elements have gives both.
     */
    groups?: { id: string; path: FieldPath }[];
    /** The lists of elements in a part, the elements of a list, and the lists of elements in an element. */
    children: OutlineNode[];
}

class Outliner {
    /** The paths of the elements of each kind that have an id. */
    private readonly paths = new Map<string, FieldPath[]>();
    /** Everything with an id, by its path: what each is called is asked of the one rule for it. */
    private readonly owned = new Map<FieldPath, Owned>();

    constructor(
        private readonly description: FieldDescription,
        design: Design,
    ) {
        for (const one of ownedIn(description, description.root, design)) {
            const key = `${one.owner} ${one.id}`;
            const path = pathOf(description, design, one.path);
            this.paths.set(key, [...(this.paths.get(key) ?? []), path]);
            this.owned.set(path, one);
        }
    }

    /** The lists of elements among some fields, each with its elements. Fields that hold none give nothing. */
    listsIn(fields: Record<string, Field>, holder: Plain, path: FieldPath): OutlineNode[] {
        return Object.entries(fields).flatMap(([name, field]) => {
            const node = this.node(field, holder[name], joinPath(path, name));
            return node.elements !== undefined || node.children.length > 0 ? [node] : [];
        });
    }

    node(field: Field, value: unknown, path: FieldPath): OutlineNode {
        // A definition never holds an element, so there is nothing to look for behind one, nor in what is left out.
        const looked = field.control !== 'definition' && value !== undefined;
        const shape = looked ? shapeOf(this.description, field, value) : undefined;
        const node: OutlineNode = { path, label: field.label, control: shape?.control ?? field.control, children: [] };
        if (shape?.control === 'group') node.children = this.listsIn(shape.fields, value as Plain, path);
        if (shape?.control !== 'list' || shape.keyed === undefined || shape.keyed === 'option') return node;
        const items = value as unknown[];
        const segments = segmentsOf(this.description, shape, items);
        const { item, keyed } = shape;
        const children = items.map((entry, position) =>
            this.element(item, entry as Plain, joinPath(path, segments[position]), field.label),
        );
        return { ...node, elements: keyed, children };
    }

    /** The elements that a list of pointers names, each with where it is. */
    private grouped(list: Field, ids: string[]): { id: string; path: FieldPath }[] {
        const kinds = list.control === 'list' && list.item.control === 'pointer' ? list.item.to : [];
        return ids.flatMap((id) =>
            kinds.flatMap((kind) => (this.paths.get(`${kind} ${id}`) ?? []).map((path) => ({ id, path }))),
        );
    }

    private called(kind: ElementKind, { id, name, unnamed }: Owned): NonNullable<OutlineNode['element']> {
        return { kind, id, name, ...(unnamed && { unnamed }) };
    }

    private element(field: Field, value: Plain, path: FieldPath, label: string): OutlineNode {
        const shape = shapeOf(this.description, field, value);
        const fields = shape?.control === 'group' || shape?.control === 'kindSwitch' ? fieldsOf(shape, value) : {};
        const own = this.owned.get(path);
        const grouping = Object.entries(fields).filter(([, inner]) => inner.control === 'list' && inner.groups);
        const groups = grouping.flatMap(([name, inner]) => this.grouped(inner, value[name] as string[]));
        return {
            path,
            label,
            control: shape?.control ?? field.control,
            ...(own && own.owner !== 'option' && { element: this.called(own.owner, own) }),
            ...(grouping.length > 0 && { groups }),
            children: this.listsIn(fields, value, path),
        };
    }
}

/**
 * The navigation of the editor: every top-level part of a design, with the lists of elements in it and their
 * elements, down to the lists inside an element (a band's thresholds). It reads the design once and builds no form,
 * so it is cheap enough to make again after every change. A constant, such as the schema version, is left out.
 */
export function outlineOf(design: Design): OutlineNode[] {
    const description = describeDesignFields();
    const outliner = new Outliner(description, design);
    const fields = description.root.control === 'group' ? description.root.fields : {};
    return Object.entries(fields)
        .filter(([, field]) => field.control !== 'constant')
        .map(([name, field]) => outliner.node(field, (design as unknown as Plain)[name], name));
}
