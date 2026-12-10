// What each element of a design is called in words: by its name, or, for one without a name of its own, from what the
// rules say of it (a threshold: its band and the AP it starts at). The design check's warnings are worded with these
// in the GM view, the API and, once they read it from here, the design sheet and the editor, so an element is called
// the same everywhere.
import { format, langKey } from '../foundry/i18n';
import { type OutlineNode, outlineOf } from '../rules/editing';
import type { Design } from '../rules/schema/design';

/** The words for an element without a name, which the editor's language block holds (`Editor.Ui.Unnamed`). */
const UNNAMED = 'Editor.Ui.Unnamed';

const hasWords = (key: string): boolean => game.i18n.has(langKey(key));

/** One element's label, from the rules' outline node for it. */
function labelOf({ id, name, kind, unnamed }: NonNullable<OutlineNode['element']>): string {
    if (!unnamed) return name;
    const data = { id, within: unnamed.within ?? '', mark: unnamed.mark === undefined ? '' : String(unnamed.mark) };
    const ownKey = `${UNNAMED}.${kind}`;
    if (hasWords(ownKey)) return format(ownKey, data);
    return unnamed.within === undefined ? id : format(`${UNNAMED}.Within`, data);
}

/** What every element of a design is called, by its id. */
export function elementLabelsOf(design: Design): Map<string, string> {
    const labels = new Map<string, string>();
    const visit = (node: OutlineNode): void => {
        if (node.element && !labels.has(node.element.id)) labels.set(node.element.id, labelOf(node.element));
        node.children.forEach(visit);
    };
    outlineOf(design).forEach(visit);
    return labels;
}
