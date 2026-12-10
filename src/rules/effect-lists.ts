import { resultFor } from './results';
import type { CheckOption, Result, Results } from './schema/checks';
import type { Degree } from './schema/common';
import type { Design } from './schema/design';
import type { Effect } from './schema/effects';
import type { GrantOrigin } from './schema/events';
import type { Obstacle } from './schema/obstacles';

/**
 * One list of effects in a design: the element that has it, and which of that element's lists it is. Element ids
 * share one namespace, so the two name the list for as long as the design keeps it, wherever the element moves.
 */
export interface EffectList {
    element: string;
    list: string;
    effects: Effect[];
}

/** An element with check options and results: an obstacle, a complication, an opportunity or an activity. */
interface Checked {
    id: string;
    options: CheckOption[];
    results: Results;
    automaticResult?: Result;
}

const RESULT = 'result';

/**
 * The effects of the result that applies to a degree. The list is named as the element's result and not for a
 * degree: an event has one degree, so "its result" names what it fired, and stays the same name when an author adds
 * or removes a critical result, which changes the result that applies to it.
 */
export function resultEffects({ id, results }: Pick<Checked, 'id' | 'results'>, degree: Degree): EffectList {
    return { element: id, list: RESULT, effects: resultFor(results, degree)?.effects ?? [] };
}

export const automaticEffects = ({ id, automaticResult }: Pick<Checked, 'id' | 'automaticResult'>): EffectList => ({
    element: id,
    list: 'automaticResult',
    effects: automaticResult?.effects ?? [],
});

export const successEffects = ({ id }: { id: string }, option: CheckOption): EffectList => ({
    element: id,
    list: `option:${option.id}`,
    effects: option.onSuccess,
});

const AUTO_COMPLETE = 'autoComplete';

export const autoCompleteEffects = ({ id, autoComplete }: Obstacle): EffectList => ({
    element: id,
    list: AUTO_COMPLETE,
    effects: autoComplete?.effects ?? [],
});

/** The effects of an element that has one list of its own: a reason, a timer or an extra day. */
export const ownEffects = ({ id, effects }: { id: string; effects: Effect[] }): EffectList => ({
    element: id,
    list: 'effects',
    effects,
});

/** The effect lists of an element that an origin can be asked about: its automatic result and its options'. */
function checkEffectLists(element: Checked): EffectList[] {
    return [automaticEffects(element), ...element.options.map((option) => successEffects(element, option))];
}

function effectLists({
    awareness,
    obstacles,
    complications,
    opportunities,
    timers,
    preparation,
}: Design): EffectList[] {
    return [
        ...obstacles.map(autoCompleteEffects),
        ...[...obstacles, ...complications, ...opportunities, ...preparation.activities].flatMap(checkEffectLists),
        ...[...awareness.reasons, ...timers, ...preparation.extraDays].map(ownEffects),
    ];
}

const isGrant = ({ kind }: Effect): boolean => kind === 'grantEdgePoint';

/**
 * Where the grant effect at `index` of a list sits. It is counted among the grants of its list and not among all of
 * the effects, so that it stays the same grant when the design puts other effects in front of it.
 */
export function grantOrigin({ element, list, effects }: EffectList, index: number): GrantOrigin {
    return { element, list, grant: effects.slice(0, index).filter(isGrant).length };
}

/** An obstacle completes by itself once and stays complete, so its effects fire once in a run whatever its log. */
export const firesOncePerRun = ({ list }: GrantOrigin): boolean => list === AUTO_COMPLETE;

/**
 * Whether the design still has the grant effect an origin names.
 *
 * A result's grant is never still there once replay has left it unclaimed. The event that recorded it applied, so
 * its result fired and claimed what it grants now, position by position. What is left is what the result no longer
 * grants: the design lost it, whichever degree's result that was when it was recorded.
 */
export function hasGrant(design: Design, { element, list, grant }: GrantOrigin): boolean {
    if (list === RESULT) return false;
    return effectLists(design).some(
        (candidate) =>
            candidate.element === element &&
            candidate.list === list &&
            candidate.effects.filter(isGrant).length > grant,
    );
}
