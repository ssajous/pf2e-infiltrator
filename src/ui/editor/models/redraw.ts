import type { FieldPath } from '../../../rules/editing';

/** What a control holds that is the GM's and not yet the design's, read just before the form is drawn again. */
export interface ControlState {
    /** The field the control is for, with how it commits: a kind select and a value can share a field. */
    path: FieldPath;
    value: string;
    /** The GM has typed into it since it was drawn, and the change is not committed yet. */
    dirty: boolean;
    focused: boolean;
    /** Where the caret or the selection was, in a text control. */
    selection?: [start: number, end: number];
}

/**
 * What to put back on the redrawn form: the value of each control the GM was typing into, and the focus and caret
 * of the one that had the focus, for each control the new form still has at the same path. A redraw comes with
 * every commit and every other GM's edit; without this it would wipe text typed in the meantime.
 */
export const carryOver = (prior: ControlState[], present: ReadonlySet<FieldPath>): ControlState[] =>
    prior.filter(({ path, dirty, focused }) => (dirty || focused) && present.has(path));

/** A stored value as a control shows it. */
const shownAs = (value: unknown): string => (value === undefined || value === null ? '' : String(value));

/**
 * Whether an edit refused as stale may be made again at once with what the form shows now. It may when the field
 * still holds what the GM saw when it was drawn: then only something beside it changed, such as another effect
 * of the same list. Otherwise someone changed the field itself, and the GM decides again.
 */
export const mayRetry = (stored: unknown, shown: string): boolean => shownAs(stored) === shown;

/** What a change event from a field asks of the editor. */
export type ChangeAction = 'commit' | 'carry' | 'ignore';

/**
 * What to do with a change event. A control that commits nothing (a select that only picks what to add, a rich text
 * editor's own source view) is ignored. While the form is being drawn again the browser fires a change on the field
 * that had the focus as it takes it out of the page: that is not the GM finishing it, so its value is carried to the
 * new field, still unsaved, and committed when the GM leaves that field.
 */
export function changeAction({ commits, replacing }: { commits: boolean; replacing: boolean }): ChangeAction {
    if (!commits) return 'ignore';
    return replacing ? 'carry' : 'commit';
}

/**
 * Whether leaving a field commits it: when it holds typing that no change event committed, as when its value was
 * carried across a redraw and the GM then leaves it without typing more, so the browser sees no change.
 */
export const commitsOnLeave = ({ dirty, replacing }: { dirty: boolean; replacing: boolean }): boolean =>
    dirty && !replacing;
