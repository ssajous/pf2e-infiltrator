import { type ElementReference, definedIn } from '../elements';
import { CHECKED_KINDS } from '../schema/field-meta';
import { inReplayOrder } from '../events';
import { referencesOf } from '../reducer/orphans';
import type { Design } from '../schema/design';
import type { LogEvent } from '../schema/events';
import type { Log } from '../schema/run';
import { type Edit, applyEdit } from './edits';

/** What a run of a design would lose if the design were changed. */
export interface RunImpact {
    /** Events that take effect now and would point at nothing afterwards, and so have no effect, in log order. */
    orphaned: { event: string; missing: ElementReference }[];
    /**
     * Results that named a check option the changed design no longer has under that id. They still apply to their
     * element, but the success is no longer known to be on that option, which conditions and DC overrides may wait
     * for.
     */
    forgottenOptions: { event: string; element: string; option: string }[];
    /** Undone events that would be orphans if they were redone afterwards. They cost nothing until then. */
    orphanedIfRedone: { event: string; missing: ElementReference }[];
}

const nothingLost = (): RunImpact => ({ orphaned: [], forgottenOptions: [], orphanedIfRedone: [] });

/** The check option a result names, as a reference to it. An event that orphans without it is not asked here. */
function optionNamed(event: LogEvent): ElementReference | undefined {
    if (!('option' in event) || event.option === undefined || event.kind === 'applyOptionEffect') return undefined;
    const [element] = referencesOf(event);
    return element && { expected: CHECKED_KINDS, id: element.id, option: event.option };
}

/**
 * What a run with this log would lose when its design changes from `before` to `after`. A run names elements by
 * their ids in every event, and its log is never rewritten. So an id that is renamed or removed in the design
 * orphans the events that name it, although a rename leaves no pointer in the design itself dangling.
 */
export function runImpact(before: Design, after: Design, log: Log): RunImpact {
    const [had, has] = [definedIn(before), definedIn(after)];
    const lost = (reference: ElementReference) => had(reference) && !has(reference);
    const impact = nothingLost();
    for (const event of inReplayOrder(log)) {
        const missing = referencesOf(event).find(lost);
        if (event.undone) {
            if (missing) impact.orphanedIfRedone.push({ event: event.id, missing });
            continue;
        }
        const option = optionNamed(event);
        if (missing) impact.orphaned.push({ event: event.id, missing });
        else if (option?.option !== undefined && lost(option)) {
            impact.forgottenOptions.push({ event: event.id, element: option.id, option: option.option });
        }
    }
    return impact;
}

/** What a run with this log would lose by an edit. Nothing, when the edit is refused. */
export function impactOfEdit(design: Design, edit: Edit, log: Log): RunImpact {
    const edited = applyEdit(design, edit);
    return edited.ok ? runImpact(design, edited.design, log) : nothingLost();
}
