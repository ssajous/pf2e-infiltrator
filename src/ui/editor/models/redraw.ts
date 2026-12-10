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
    /**
     * What the drawing the GM typed into showed: what the form saw there, the value as the control showed it, and
     * the mark of that drawing's design. Carried typing is committed against them, not against the new drawing,
     * which may show another GM's change to the field, or another item at its path.
     */
    seen?: string;
    shown: string;
    drawn?: string;
    /**
     * A number field holds text it cannot read as a number, such as `-` or `1e`. The browser gives its value as
     * empty, which is not what the GM typed: carried as typing, leaving the field would take its value away.
     */
    unreadable?: boolean;
}

/** The data attributes a carried control is given, so that committing it is checked against what the GM saw. */
export const carriedData = ({ seen, shown, drawn }: ControlState): Record<string, string> => ({
    dirty: 'true',
    shown,
    ...(seen !== undefined && { seen }),
    ...(drawn !== undefined && { drawn }),
});

/**
 * What to put back on the redrawn form: the value of each control the GM was typing into, and the focus and caret
 * of the one that had the focus, for each control the new form still has at the same path. A number field that
 * holds what it cannot read is not carried as typing: the redrawn form says at the field why it was lost. A redraw comes with
 * every commit and every other GM's edit; without this it would wipe text typed in the meantime.
 */
export const carryOver = (prior: ControlState[], present: ReadonlySet<FieldPath>): ControlState[] =>
    prior
        .filter(({ path, dirty, focused }) => (dirty || focused) && present.has(path))
        .map((state) => (state.unreadable ? { ...state, dirty: false } : state));

/** A stored value as a control shows it. */
const shownAs = (value: unknown): string => (value === undefined || value === null ? '' : String(value));

/**
 * Whether an edit refused as stale may be made again at once with what the design holds now. It may when only the
 * GM's own edits in place came since the drawing it was made from (`OwnEdits`), so the path still names the field
 * the GM saw, and the field still holds what it showed: then only something beside it changed, such as another
 * field of the same item. After another GM's edit it may not even when the field holds the same value, since an
 * item that another GM put at the same position may hold the same value too. The GM then decides again.
 */
export const mayRetry = ({ stored, shown, inPlace }: { stored: unknown; shown: string; inPlace: boolean }): boolean =>
    inPlace && shownAs(stored) === shown;

/** What a change event from a field asks of the editor. */
type ChangeAction = 'commit' | 'carry' | 'ignore';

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
