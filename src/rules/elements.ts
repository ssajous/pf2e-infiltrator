import { owned } from './fields/own-ids';
import { mapRecord } from './records';
import type { CheckOption } from './schema/checks';
import type { Design } from './schema/design';
import { CHECKED_KINDS, ELEMENT_KINDS, type ElementKind } from './schema/field-meta';

/** What an element of each kind is. A kind without a type here does not compile. */
interface ElementTypes {
    flag: Design['flags'][number];
    startOption: Design['startOptions'][number];
    band: Design['awareness']['bands'][number];
    threshold: Design['awareness']['bands'][number]['thresholds'][number];
    reason: Design['awareness']['reasons'][number];
    objective: Design['objectives'][number];
    obstacle: Design['obstacles'][number];
    complication: Design['complications'][number];
    opportunity: Design['opportunities'][number];
    timer: Design['timers'][number];
    edgePoint: Design['edgeLibrary'][number];
    extraDay: Design['preparation']['extraDays'][number];
    activity: Design['preparation']['activities'][number];
}

type ElementLists = { [Kind in ElementKind]: ElementTypes[Kind][] };

/**
 * The elements of a design by kind, each kind in the order the design has them. Where they are is not written
 * here: the schema marks the id of every element (`ownIdSchema`), and one walk of the design finds them by it.
 */
function elementLists(design: Design): ElementLists {
    const lists = Object.fromEntries(ELEMENT_KINDS.map((kind): [string, unknown[]] => [kind, []])) as ElementLists;
    for (const { owner, value } of owned(design)) {
        if (owner !== 'option') (lists[owner] as unknown[]).push(value);
    }
    return lists;
}

export type { ElementKind };

/** An id that must name an element of one of the `expected` kinds, and an option of that element when one is given. */
export interface ElementReference {
    expected: readonly ElementKind[];
    id: string;
    option?: string;
}

type Checkable = { id: string; options?: CheckOption[] };

/**
 * For one design, as often as asked: the elements of some kinds that have an id, and the check options of those.
 * Two elements of different kinds can have one id, so an option is always looked for on every element the id may
 * mean, and on no element of a kind it cannot.
 */
function namedIn(design: Design): (expected: readonly ElementKind[], id: string) => Checkable[] {
    const lists = elementLists(design);
    return (expected, id) =>
        expected.flatMap((kind): Checkable[] => lists[kind].filter((element) => element.id === id));
}

/** The check options that an id may mean, for a pointer that takes elements of the kinds given. */
export function optionsIn(design: Design): (expected: readonly ElementKind[], id: string) => CheckOption[] {
    const named = namedIn(design);
    return (expected, id) => named(expected, id).flatMap(({ options = [] }) => options);
}

/** Answers, for one design and as often as asked, whether the design has what a reference names. */
export function definedIn(design: Design): (reference: ElementReference) => boolean {
    const named = namedIn(design);
    const options = optionsIn(design);
    return ({ expected, id, option }) => {
        if (option === undefined) return named(expected, id).length > 0;
        return options(expected, id).some((candidate) => candidate.id === option);
    };
}

/** Whether the design has what a reference names. */
export const isDefined = (design: Design, reference: ElementReference): boolean => definedIn(design)(reference);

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
