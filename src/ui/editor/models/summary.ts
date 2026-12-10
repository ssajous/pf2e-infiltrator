import type { OutlineNode } from '../../../rules/editing';
import { listsOf } from './navigation';
import type { EditorWords } from './words';

/** One line of what a design holds. */
export interface SummaryLine {
    label: string;
    count: number;
}

/**
 * What a design holds, for its page's view mode: how many elements each of its lists of elements has, in the order
 * of the schema. It is read from the outline the navigation is drawn from, so a new list of elements shows here
 * as it does there.
 */
export const designSummary = (outline: OutlineNode[], words: Pick<EditorWords, 'text'>): SummaryLine[] =>
    outline.flatMap(listsOf).map((list) => ({ label: words.text(list.label), count: list.children.length }));
