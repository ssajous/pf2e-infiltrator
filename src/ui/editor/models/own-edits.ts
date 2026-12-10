import { type Edit, type FieldPath, formAt } from '../../../rules/editing';
import type { Design } from '../../../rules/schema/design';

/** One edit the GM made here, from the design it started from to the design it made, each by its mark. */
export interface OwnStep {
    from: string;
    to: string;
    /** It left every path naming what it named before (`keepsPaths`). */
    inPlace: boolean;
}

/** How many of the GM's own edits are remembered: far more than a drawing is ever behind by. */
const REMEMBERED = 64;

/**
 * Whether an edit, made to `before`, left every path naming what it named: a `set` whose value stayed where it was
 * (`subject` is where the edit's value is now), or a `remove` of an optional field or a keyed entry, which shifts
 * nothing. Adding, taking away, copying or moving an item of a list shifts the positions after it, a rename changes
 * the paths through an id, and a switch changes what the fields under it are.
 */
export function keepsPaths(edit: Pick<Edit, 'kind' | 'path'>, subject: FieldPath, before: Design): boolean {
    if (edit.kind === 'set') return subject === edit.path;
    // A removal names the value that held what it took away: a list for an item, an object for anything else.
    if (edit.kind === 'remove') return formAt(before, subject)?.control !== 'list';
    return false;
}

/**
 * Whether two designs differ only in the given top-level fields. The design an edit is read back as after its write
 * can hold another GM's write to another field, made inside the same round trip: the step from before to after is
 * then not the GM's own alone.
 */
export function differsOnlyIn(before: Design, after: Design, fields: readonly string[]): boolean {
    const keep = new Set(fields);
    const valueOf = (design: Design, key: string) =>
        JSON.stringify((design as unknown as Record<string, unknown>)[key]);
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    return [...keys].every((key) => keep.has(key) || valueOf(before, key) === valueOf(after, key));
}

/**
 * The edits the GM made in this editor, which tell what a drawing is behind by. What the form saw of an item that
 * a path reaches by position covers the whole item (`seenAt`), so the GM's own commit of one field makes what the
 * form saw of every other control and button of that item out of date until the sheet is drawn again. When nothing
 * but such commits came between the drawing and the design as it is, every path still names what the GM saw there,
 * and what the form saw may be taken again from the design as it is. After anything else (another GM's edit, or the
 * GM's own move or delete) it may not: a path may now name another item.
 */
export class OwnEdits {
    #steps: OwnStep[] = [];

    record(step: OwnStep): void {
        this.#steps = [...this.#steps.slice(1 - REMEMBERED), step];
    }

    /** Whether the GM's own edits that kept every path are all that came between a drawing and the design now. */
    onlyInPlaceSince(drawn: string, now: string): boolean {
        let at = now;
        for (let index = this.#steps.length - 1; index >= 0 && at !== drawn; index -= 1) {
            const step = this.#steps[index];
            if (step.to !== at) continue;
            if (!step.inPlace) return false;
            at = step.from;
        }
        return at === drawn;
    }
}

/**
 * What a structural button hands back as what the form saw, once the GM's earlier commits are written: what its
 * drawing showed, or, when only the GM's own edits in place came since, what is there now. Undefined when there
 * is nothing at its path to act on.
 */
export const seenToSend = ({
    pressed,
    fresh,
    inPlace,
}: {
    pressed: string | undefined;
    fresh: string | undefined;
    inPlace: boolean;
}): string | undefined => (inPlace ? fresh : pressed);
