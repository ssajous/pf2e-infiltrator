import type { Degree } from './schema/common';

type ByDegree<Result> = Partial<Record<Degree, Result>>;

// A rule of this module, not of the book. Published activities and obstacles mostly write one result for a success
// and one for a failure, and mean the critical ones to do at least as much. So a critical degree that has no result
// of its own uses the result of the plain degree beside it. A plain success or failure with no result has none.
const NEXT_LESS_EXTREME: Partial<Record<Degree, Degree>> = { criticalSuccess: 'success', criticalFailure: 'failure' };

/**
 * The degree whose authored result applies to a degree: its own when it has one, and otherwise that of the next
 * less extreme degree when that has one. None when neither has. An author who wants a critical degree to do
 * nothing writes an empty result for it.
 */
export function degreeUsed<Result>(results: ByDegree<Result>, degree: Degree): Degree | undefined {
    if (results[degree] !== undefined) return degree;
    const lesser = NEXT_LESS_EXTREME[degree];
    return lesser !== undefined && results[lesser] !== undefined ? lesser : undefined;
}

/** The authored result that applies to a degree. Everything that reads results by degree reads them through this. */
export function resultFor<Result>(results: ByDegree<Result>, degree: Degree): Result | undefined {
    const used = degreeUsed(results, degree);
    return used === undefined ? undefined : results[used];
}

/** The degree the players are shown for a result: the one its result is faked as, or the degree itself. */
export const shownDegree = (results: ByDegree<{ fakeAs?: Degree }>, degree: Degree): Degree =>
    resultFor(results, degree)?.fakeAs ?? degree;
