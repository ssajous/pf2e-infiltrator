import type { FieldPath, FormNode } from '../../../rules/editing';
import { type FieldView, type FormContext, allViews, fieldView } from './form';
import { type NavigationModel, OVERVIEW } from './navigation';

export interface MainModel {
    title: string;
    /** The element selected, which can be copied or deleted as a whole. None for a part. */
    element?: { path: FieldPath; token?: string; warned: boolean };
    fields: FieldView[];
    /** Reasons for a refused edit that belong to no field drawn here. */
    unplaced: string[];
}

export interface MainInput {
    selected: FieldPath;
    /** The form of what is selected. The overview needs none: its fields come with the navigation. */
    node: FormNode | undefined;
    navigation: NavigationModel;
    context: FormContext;
}

function titleOf({ selected, navigation }: MainInput): string {
    for (const part of navigation.parts) {
        if (part.path === selected) return part.label;
        const item = part.lists.flatMap((list) => list.items).find(({ path }) => path === selected);
        if (item) return item.title;
    }
    return '';
}

function selectedElement({ selected, navigation }: MainInput): MainModel['element'] {
    const item = navigation.parts
        .flatMap((part) => part.lists.flatMap((list) => list.items))
        .find(({ path }) => path === selected);
    if (!item) return undefined;
    return { path: item.path, warned: item.warned, ...(item.token !== undefined && { token: item.token }) };
}

/** The main column: the form of the selected part or element. */
export function mainModel(input: MainInput): MainModel {
    const { selected, node, navigation, context } = input;
    const nodes = selected === OVERVIEW ? navigation.overview : node ? [node] : [];
    const fields = nodes.map((each) => fieldView(each, context, selected !== OVERVIEW));
    const drawn = new Set(fields.flatMap(allViews).map(({ path }) => path));
    const unplaced = [...context.errors].flatMap(([path, messages]) => (drawn.has(path) ? [] : messages));
    const element = selectedElement(input);
    return { title: titleOf(input), ...(element && { element }), fields, unplaced };
}
