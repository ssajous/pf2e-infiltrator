import type { Field, FieldDescription, FieldPath, FormNode } from '../../../rules/editing';
import type { IdOwner } from '../../../rules/schema/field-meta';
import { type FormContext, type Option, idsInside, itemTitle } from './form';
import { UI } from './words';

/** The path the overview has: the design itself, whose fields that no other part shows it shows. */
export const OVERVIEW: FieldPath = '';

export interface NavItem {
    path: FieldPath;
    title: string;
    position: number;
    selected: boolean;
    warned: boolean;
    first: boolean;
    last: boolean;
    token?: string;
}

export interface NavList {
    path: FieldPath;
    label: string;
    /** A new element of this list is named by the GM first, so that its id is made from its name. */
    named: boolean;
    addKinds?: Option[];
    token?: string;
    items: NavItem[];
}

export interface NavPart {
    path: FieldPath;
    label: string;
    selected: boolean;
    warned: boolean;
    lists: NavList[];
}

export interface NavigationModel {
    parts: NavPart[];
    /** The lists shown here, which the main column shows as links. */
    navigated: Set<FieldPath>;
    /** The design's fields the overview shows. */
    overview: FormNode[];
    /** The element the navigation lists that holds each element or option id, for a warning to link to. */
    holderOf: Map<string, FieldPath>;
    /** The part the selection is in, when it is anywhere. */
    selectedPart?: FieldPath;
    /** Whether the selection is an element rather than a part. */
    selectedElement: boolean;
}

/** The owners whose elements have a name or a label, from which a new one's id is made. */
export function namedOwners(description: FieldDescription): Set<IdOwner> {
    const named = new Set<IdOwner>();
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
            const hasName = fieldsOf(field.item).some((inner) => inner.control === 'text' && inner.required);
            if (field.keyed !== undefined && hasName) named.add(field.keyed);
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
    return named;
}

type ListNode = Extract<FormNode, { control: 'list' }>;

/** The lists of elements a part of the design holds: itself, or those among its own fields. */
function elementListsOf(node: FormNode): ListNode[] {
    if (node.control === 'list') return node.keyed !== undefined ? [node] : [];
    if (node.control !== 'group') return [];
    return Object.values(node.fields).flatMap((field) =>
        field.control === 'list' && field.keyed !== undefined ? [field] : [],
    );
}

const tokenOf = (node: FormNode): { token?: string } =>
    'token' in node && node.token !== undefined ? { token: String(node.token) } : {};

export interface NavigationInput {
    /** The form of the whole design. */
    design: FormNode;
    selected: FieldPath;
    context: Pick<FormContext, 'words' | 'warned'>;
    named: ReadonlySet<IdOwner>;
}

/**
 * The navigation column: a part for each field of the design that holds elements, with its elements, after an
 * overview of everything else. It follows the order of the schema, so a new field shows up in it by itself.
 */
export function navigationModel({ design, selected, context, named }: NavigationInput): NavigationModel {
    const { words, warned } = context;
    const fields = design.control === 'group' ? Object.values(design.fields) : [];
    const holderOf = new Map<string, FieldPath>();
    const navList = (list: ListNode): NavList => {
        const items = list.items.map((item, position) => {
            const ids = idsInside(item);
            for (const id of ids) if (!holderOf.has(id)) holderOf.set(id, item.path);
            return {
                path: item.path,
                title: itemTitle(item, position, words),
                position,
                selected: item.path === selected,
                warned: ids.some((id) => warned.has(id)),
                first: position === 0,
                last: position === list.items.length - 1,
                ...tokenOf(item),
            };
        });
        const addKinds = list.kinds?.map(({ value, label }, index) => ({
            value,
            label: words.text(label),
            selected: index === 0,
        }));
        return {
            path: list.path,
            label: words.text(list.label),
            named: list.keyed !== undefined && named.has(list.keyed),
            ...(addKinds && { addKinds }),
            ...tokenOf(list),
            items,
        };
    };
    const holding = fields.filter((field) => elementListsOf(field).length > 0);
    const overview = fields.filter((field) => !holding.includes(field));
    const parts: NavPart[] = holding.map((field) => {
        const lists = elementListsOf(field).map(navList);
        const items = lists.flatMap((list) => list.items);
        return {
            path: field.path,
            label: words.text(field.label),
            selected: field.path === selected || items.some((item) => item.selected),
            warned: items.some((item) => item.warned),
            lists,
        };
    });
    const overviewPart: NavPart = {
        path: OVERVIEW,
        label: words.text(`${UI}.Overview`),
        selected: selected === OVERVIEW,
        warned: false,
        lists: [],
    };
    const all = [overviewPart, ...parts];
    const selectedPart = all.find((part) => part.selected)?.path;
    return {
        parts: all,
        navigated: new Set(parts.flatMap((part) => part.lists.map((list) => list.path))),
        overview,
        holderOf,
        ...(selectedPart !== undefined && { selectedPart }),
        selectedElement: parts.some((part) => part.lists.some((list) => list.items.some((item) => item.selected))),
    };
}
