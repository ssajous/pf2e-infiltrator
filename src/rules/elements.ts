import { mapRecord } from './records';
import type { CheckOption } from './schema/checks';
import type { Design } from './schema/design';
import { CHECKED_KINDS, type ElementKind } from './schema/field-meta';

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
    } satisfies Record<ElementKind, { id: string }[]>;
}

type ElementLists = ReturnType<typeof elementLists>;

export type { ElementKind };

/** An id that must name an element of one of the `expected` kinds, and an option of that element when one is given. */
export interface ElementReference {
    expected: readonly ElementKind[];
    id: string;
    option?: string;
}

/** Whether the design has what a reference names. */
export function isDefined(design: Design, { expected, id, option }: ElementReference): boolean {
    const ids = elementIds(design);
    if (!expected.some((kind) => ids[kind].includes(id))) return false;
    if (option === undefined) return true;
    return checkedElements(design).some((element) => element.id === id && element.options.some((o) => o.id === option));
}

/** One function for each kind of element. A kind without one does not compile. */
export type ElementMappers<Result> = {
    [Kind in ElementKind]: (element: ElementLists[Kind][number]) => Result;
};

/** Maps every element of a design with the function for its kind, kind by kind. */
export function mapElements<Result>(design: Design, mappers: ElementMappers<Result>): Result[] {
    const lists = elementLists(design);
    // TypeScript cannot follow that the function picked by a kind takes the elements listed under that kind.
    const mapperOf = mappers as Record<ElementKind, (element: { id: string }) => Result>;
    return (Object.keys(lists) as ElementKind[]).flatMap((kind) => lists[kind].map(mapperOf[kind]));
}

/** Every element id of a design. They share one namespace, so a new element must take none of them. */
export const takenIds = (design: Design): Set<string> => new Set(Object.values(elementIds(design)).flat());

/** The ids a design defines, by kind of element. */
export function elementIds(design: Design): Record<ElementKind, string[]> {
    return mapRecord<ElementKind, { id: string }[], string[]>(elementLists(design), (elements) =>
        elements.map(({ id }) => id),
    );
}

export { CHECKED_KINDS };

interface CheckedElement {
    id: string;
    options: CheckOption[];
}

export function checkedElements(design: Design): CheckedElement[] {
    const lists = elementLists(design);
    return CHECKED_KINDS.flatMap((kind): CheckedElement[] => lists[kind]);
}
