import type { FieldPath, FormNode } from '../../../rules/editing';
import { type FieldView, type FormContext, allViews, fieldView } from './form';
import { type NavItem, type NavigationModel, OVERVIEW } from './navigation';

export interface MainModel {
    title: string;
    /** The element selected, which can be copied or deleted as a whole. None for a part. */
    element?: { path: FieldPath; seen: string; warned: boolean; domId: string };
    fields: FieldView[];
    /** Reasons for a refused edit that belong to no field drawn here. */
    unplaced: string[];
}

export interface MainInput {
    selected: FieldPath;
    /** The forms to draw: those of the overview's fields, or that of the selected part or element. */
    nodes: FormNode[];
    navigation: NavigationModel;
    context: FormContext;
}

/** The navigation entry of an element, wherever the navigation draws it. */
function entryAt({ parts }: NavigationModel, path: FieldPath): NavItem | undefined {
    const items = parts.flatMap((part) => part.lists.flatMap((list) => list.items));
    return [...items, ...items.flatMap((item) => item.grouped)].find((item) => item.path === path);
}

/** The main column: the form of the selected part or element. */
export function mainModel({ selected, nodes, navigation, context }: MainInput): MainModel {
    const fields = nodes.map((node) => fieldView(node, context, selected !== OVERVIEW));
    const drawn = new Set(fields.flatMap(allViews).map(({ path }) => path));
    const unplaced = [...context.errors].flatMap(([path, messages]) => (drawn.has(path) ? [] : messages));
    const entry = entryAt(navigation, selected);
    const part = navigation.parts.find(({ path }) => path === selected);
    const [node] = nodes;
    const element =
        entry && node
            ? { path: entry.path, seen: node.seen, warned: entry.warned, domId: context.domId(entry.path) }
            : undefined;
    return { title: entry?.title ?? part?.label ?? '', ...(element && { element }), fields, unplaced };
}
