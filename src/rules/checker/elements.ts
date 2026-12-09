import type { CheckOption } from '../schema/checks';
import type { Design } from '../schema/design';

/** Every list of elements that carry an id, by the kind of element it holds. */
function elementLists(design: Design) {
    return {
        flag: design.flags,
        startOption: design.startOptions,
        band: design.awareness.bands,
        threshold: design.awareness.bands.flatMap((band) => band.thresholds),
        reason: design.awareness.reasons,
        objective: design.objectives,
        obstacle: design.obstacles,
        complication: design.complications,
        opportunity: design.opportunities,
        timer: design.timers,
        edgePoint: design.edgeLibrary,
        extraDay: design.preparation.extraDays,
        activity: design.preparation.activities,
    } satisfies Record<string, { id: string }[]>;
}

export type ElementKind = keyof ReturnType<typeof elementLists>;

/** The ids a design defines, by kind of element. */
export function elementIds(design: Design): Record<ElementKind, string[]> {
    const lists = Object.entries(elementLists(design)) as [ElementKind, { id: string }[]][];
    return Object.fromEntries(lists.map(([kind, elements]) => [kind, elements.map(({ id }) => id)])) as Record<
        ElementKind,
        string[]
    >;
}

/** The kinds of element that offer check options. */
export const CHECKED_KINDS = ['obstacle', 'complication', 'opportunity', 'activity'] as const satisfies ElementKind[];

export interface CheckedElement {
    id: string;
    options: CheckOption[];
}

export function checkedElements(design: Design): CheckedElement[] {
    const lists = elementLists(design);
    return CHECKED_KINDS.flatMap((kind): CheckedElement[] => lists[kind]);
}
