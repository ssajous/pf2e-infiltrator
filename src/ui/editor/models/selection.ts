import type { Edit, FieldPath } from '../../../rules/editing';
import { OVERVIEW } from './navigation';

export interface AfterEdit {
    selected: FieldPath;
    edit: Pick<Edit, 'kind'>;
    /** Where the subject of the edit is now: the new item, the copy, the renamed element. */
    subject: FieldPath;
    /** The GM made the edit from the navigation, which then shows its subject. */
    follow: boolean;
    /** Whether a path still leads somewhere in the edited design. */
    resolves(path: FieldPath): boolean;
}

/**
 * Where the selection is after a successful edit: on its subject when the GM asked for that, on the renamed element
 * when the selection was what was renamed (it is then no longer where it was), and otherwise where it was. A deleted
 * selection is left as it is, for the navigation to fall back to its part.
 */
export function selectionAfter({ selected, edit, subject, follow, resolves }: AfterEdit): FieldPath {
    if (follow) return subject;
    if (selected === OVERVIEW || resolves(selected)) return selected;
    return edit.kind === 'rename' ? subject : selected;
}
