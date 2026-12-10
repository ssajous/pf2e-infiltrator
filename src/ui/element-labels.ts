import { format, localizeIfAny } from '../foundry/i18n';
import { type OutlineNode, type Unnamed, outlineOf } from '../rules/editing';
import type { Design } from '../rules/schema/design';
import type { IdOwner } from '../rules/schema/field-meta';

/**
 * What each element of a design is called in words: by its name, or, for one without a name of its own, from what
 * the rules say of it (a threshold: its band and the AP it starts at). The editor's navigation and pointers, and the
 * design check's warnings in the editor, the design sheet, the GM view and the API, all call an element by this, so
 * it is called the same everywhere.
 */

/** An element or check option as the rules name it. */
interface Named {
    id: string;
    name: string;
    owner: IdOwner;
    unnamed?: Unnamed;
}

/** The words a label is made from: a key filled in with data, and a key the language file may leave out. */
export interface LabelWords {
    format(key: string, data: Record<string, string | number>): string;
    optional(key: string): string | undefined;
}

/** The words for an element without a name, by its kind, and for any other kind (`Within`). */
const UNNAMED = 'Unnamed';

/**
 * What an element is called. One with a name or label of its own is called by it. One without is worded from what
 * the rules say of it: the element it sits in and the value the schema marks it by, in words for its kind when the
 * language file has them (a threshold: "Uneasy, from 4 AP"), else by the element it sits in and its id.
 */
export function elementLabel({ id, name, owner, unnamed }: Named, words: LabelWords): string {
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

/** What every element of a design is called, by its id, from its outline. */
export function elementLabels(outline: OutlineNode[], words: LabelWords): Map<string, string> {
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

/** What every element of a design is called, by its id, in the module's language file's words. */
export const elementLabelsOf = (design: Design): Map<string, string> =>
    elementLabels(outlineOf(design), { format, optional: localizeIfAny });
