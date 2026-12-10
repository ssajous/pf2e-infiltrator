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
