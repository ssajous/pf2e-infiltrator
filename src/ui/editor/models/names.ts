import type { OutlineNode, Unnamed } from '../../../rules/editing';
import type { IdOwner } from '../../../rules/schema/field-meta';
import { type EditorWords, UI } from './words';

/** An element or check option as the rules name it. */
export interface Named {
    id: string;
    name: string;
    owner: IdOwner;
    unnamed?: Unnamed;
}

const UNNAMED = `${UI}.Unnamed`;

/**
 * What an element is called. One with a name or label of its own is called by it. One without is worded from what
 * the rules say of it: the element it sits in and the value the schema marks it by, in words for its kind when the
 * language file has them (a threshold: "Uneasy, from 4 AP"), else by the element it sits in and its id.
 */
export function elementLabel({ id, name, owner, unnamed }: Named, words: EditorWords): string {
    if (!unnamed) return name;
    const data = {
        id,
        within: unnamed.within ?? '',
        mark: unnamed.mark === undefined ? '' : String(unnamed.mark),
    };
    const ownKey = `${UNNAMED}.${owner}`;
    if (words.optional(ownKey) !== undefined) return words.format(ownKey, data);
    return unnamed.within === undefined ? id : words.format(`${UNNAMED}.Within`, data);
}

/** What every element of a design is called, by its id, from its outline: for the design check's words. */
export function elementLabels(outline: OutlineNode[], words: EditorWords): Map<string, string> {
    const labels = new Map<string, string>();
    const visit = (node: OutlineNode): void => {
        const { element } = node;
        if (element && !labels.has(element.id)) {
            labels.set(element.id, elementLabel({ ...element, owner: element.kind }, words));
        }
        node.children.forEach(visit);
    };
    outline.forEach(visit);
    return labels;
}
