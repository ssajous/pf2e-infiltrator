import type { Field, FieldDescription, FieldPath, OutlineNode } from '../../../rules/editing';
import type { ElementKind, IdOwner } from '../../../rules/schema/field-meta';
import { type EditorWords, UI } from './words';

/** The path the overview has: the design itself, whose fields that no other part shows it shows. */
export const OVERVIEW: FieldPath = '';

export interface NavItem {
    path: FieldPath;
    /** Where the ids of the item's buttons start, so that focus comes back to one after a redraw. */
    domId: string;
    title: string;
    position: number;
    selected: boolean;
    warned: boolean;
    first: boolean;
    last: boolean;
    /** The list it is in, whose `seen` a move is checked against. */
    list: FieldPath;
    /** Elements that belong to this one and are drawn under it (an objective's obstacles). */
    grouped: NavItem[];
}

export interface NavList {
    path: FieldPath;
    domId: string;
    label: string;
    /** A new element of this list is named by the GM first, so that its id is made from its name. */
    named: boolean;
    items: NavItem[];
}

export interface NavPart {
    path: FieldPath;
    label: string;
    selected: boolean;
    warned: boolean;
    lists: NavList[];
    /** More than one list, each then under its own heading. */
    headed: boolean;
}

export interface NavigationModel {
    parts: NavPart[];
    /** The lists shown here, which the main column shows as links. */
    navigated: Set<FieldPath>;
    /** The paths of the design's fields the overview shows. */
    overview: FieldPath[];
    /** The navigation entry that holds each element id, for a warning to link to. */
    holderOf: Map<string, FieldPath>;
    /** Every part and element the navigation shows, which the selection must be one of. */
    shown: Set<FieldPath>;
    /** The part the selection is in, when it is anywhere. */
    selectedPart?: FieldPath;
}

/** Every list of elements the description has, with the fields each of its elements has. */
function elementLists(description: FieldDescription): { keyed: IdOwner; fields: Field[] }[] {
    const found: { keyed: IdOwner; fields: Field[] }[] = [];
    const resolved = (field: Field): Field =>
        field.control === 'definition' ? resolved(description.definitions[field.name]) : field;
    const fieldsOf = (field: Field): Field[] => {
        const shape = resolved(field);
        if (shape.control === 'group') return Object.values(shape.fields);
        if (shape.control === 'kindSwitch') return Object.values(shape.shared);
        return [];
    };
    const visit = (field: Field): void => {
        if (field.control === 'list') {
            if (field.keyed !== undefined) found.push({ keyed: field.keyed, fields: fieldsOf(field.item) });
            visit(field.item);
        } else if (field.control === 'group') Object.values(field.fields).forEach(visit);
        else if (field.control === 'kindSwitch') {
            [...Object.values(field.shared), ...field.kinds.flatMap(({ fields }) => Object.values(fields))].forEach(
                visit,
            );
        } else if (field.control === 'byKey') visit(field.value);
        else if (field.control === 'oneOf') field.alternatives.forEach(({ field: inner }) => visit(inner));
    };
    visit(description.root);
    Object.values(description.definitions).forEach(visit);
    return found;
}

/** The owners whose elements have a name or a label, from which a new one's id is made. */
export function namedOwners(description: FieldDescription): Set<IdOwner> {
    const named = elementLists(description).filter(({ fields }) =>
        fields.some((field) => field.control === 'text' && field.required),
    );
    return new Set(named.map(({ keyed }) => keyed));
}

/**
 * The kinds of element that each kind of element groups under itself, as the schema marks a list of pointers whose
 * elements belong to the element the list is in (an objective's obstacles).
 */
export function groupingKinds(description: FieldDescription): Map<IdOwner, ElementKind[]> {
    const grouping = new Map<IdOwner, ElementKind[]>();
    for (const { keyed, fields } of elementLists(description)) {
        for (const field of fields) {
            if (field.control !== 'list' || !field.groups || field.item.control !== 'pointer') continue;
            grouping.set(keyed, [...(grouping.get(keyed) ?? []), ...field.item.to]);
        }
    }
    return grouping;
}

export interface NavigationInput {
    /** The outline of the design, as the rules give it. */
    outline: OutlineNode[];
    selected: FieldPath;
    words: EditorWords;
    warned: ReadonlySet<string>;
    named: ReadonlySet<IdOwner>;
    grouping: ReadonlyMap<IdOwner, ElementKind[]>;
    domId(path: FieldPath): string;
}

/** The lists of elements a top-level part holds: itself, or the lists among its own fields. */
const listsOf = (node: OutlineNode): OutlineNode[] =>
    node.elements !== undefined ? [node] : node.children.filter((child) => child.elements !== undefined);

/** Every element id in an outline node, its own and those of the elements inside it. */
const idsIn = (node: OutlineNode): string[] => [
    ...(node.element ? [node.element.id] : []),
    ...node.children.flatMap(idsIn),
];

class Navigator {
    /** Each element that another groups, by its path, with the elements that group it. */
    private readonly groupedBy = new Map<FieldPath, OutlineNode[]>();
    readonly holderOf = new Map<string, FieldPath>();

    constructor(
        private readonly input: NavigationInput,
        private readonly lists: OutlineNode[],
    ) {
        for (const owner of lists.flatMap((list) => list.children)) {
            const kinds = input.grouping.get(owner.element?.kind ?? 'option') ?? [];
            const candidates = lists
                .filter((list) => list.elements !== undefined && kinds.includes(list.elements))
                .flatMap((list) => list.children);
            for (const id of owner.groups ?? []) {
                const member = candidates.find((candidate) => candidate.element?.id === id);
                if (member) this.groupedBy.set(member.path, [...(this.groupedBy.get(member.path) ?? []), owner]);
            }
        }
    }

    list(list: OutlineNode): NavList {
        const { words, named } = this.input;
        const own = list.children.filter((element) => !this.groupedBy.has(element.path));
        return {
            path: list.path,
            domId: this.input.domId(list.path),
            label: words.text(list.label),
            named: list.elements !== undefined && named.has(list.elements),
            items: own.map((element, position) => this.item(element, list, position, own.length)),
        };
    }

    private item(element: OutlineNode, list: OutlineNode, position: number, count: number): NavItem {
        const { selected, warned, domId } = this.input;
        const ids = idsIn(element);
        for (const id of ids) if (!this.holderOf.has(id)) this.holderOf.set(id, element.path);
        const grouped = this.membersOf(element);
        return {
            path: element.path,
            domId: domId(element.path),
            title: element.element?.name ?? element.path,
            position: list.children.indexOf(element),
            selected: element.path === selected,
            warned: ids.some((id) => warned.has(id)),
            first: position === 0,
            last: position === count - 1,
            list: list.path,
            grouped,
        };
    }

    /** The elements that belong to this one, in its own order, each drawn under it. */
    private membersOf(element: OutlineNode): NavItem[] {
        const members = [...this.groupedBy].filter(([, owners]) => owners.includes(element));
        const order = element.groups ?? [];
        return members
            .map(([path]) => this.memberAt(path))
            .filter((member): member is { node: OutlineNode; list: OutlineNode } => member !== undefined)
            .sort((a, b) => order.indexOf(a.node.element?.id ?? '') - order.indexOf(b.node.element?.id ?? ''))
            .map(({ node, list }) => ({ ...this.item(node, list, 0, 1), first: true, last: true, grouped: [] }));
    }

    private memberAt(path: FieldPath): { node: OutlineNode; list: OutlineNode } | undefined {
        for (const list of this.lists) {
            const node = list.children.find((child) => child.path === path);
            if (node) return { node, list };
        }
        return undefined;
    }
}

/** Every entry of a part, the elements under others included. */
const entriesOf = (part: NavPart): NavItem[] =>
    part.lists.flatMap((list) => list.items.flatMap((item) => [item, ...item.grouped]));

/**
 * The navigation column: an overview of the fields that hold no elements, then a part for each field that holds
 * elements, in the order of the schema, with its elements. An element that another groups (an objective's obstacle)
 * is drawn under each element that groups it, and in its own list only when none does.
 */
export function navigationModel(input: NavigationInput): NavigationModel {
    const { outline, selected, words } = input;
    const holding = outline.filter((node) => listsOf(node).length > 0);
    const allLists = holding.flatMap(listsOf);
    const navigator = new Navigator(input, allLists);
    const parts: NavPart[] = holding.map((node) => {
        const lists = listsOf(node).map((list) => navigator.list(list));
        const part = { path: node.path, label: words.text(node.label), lists, headed: lists.length > 1 };
        const entries = entriesOf({ ...part, selected: false, warned: false });
        return {
            ...part,
            selected: node.path === selected || entries.some((entry) => entry.selected),
            warned: entries.some((entry) => entry.warned),
        };
    });
    const overviewPart: NavPart = {
        path: OVERVIEW,
        label: words.text(`${UI}.Overview`),
        selected: selected === OVERVIEW,
        warned: false,
        lists: [],
        headed: false,
    };
    const all = [overviewPart, ...parts];
    const selectedPart = all.find((part) => part.selected)?.path;
    return {
        parts: all,
        navigated: new Set(allLists.map((list) => list.path)),
        overview: outline.filter((node) => !holding.includes(node)).map((node) => node.path),
        holderOf: navigator.holderOf,
        shown: new Set(all.flatMap((part) => [part.path, ...entriesOf(part).map((entry) => entry.path)])),
        ...(selectedPart !== undefined && { selectedPart }),
    };
}
