import { definedIn } from '../elements';
import { references } from '../fields/references';
import type { Design } from '../schema/design';
import { NO_ELEMENT } from './references';
import { type DesignWarning, warning } from './warnings';

// Every obstacle offers 2 to 5 ways through: the pattern across published infiltrations recorded in the
// pf2e-infiltration skill's dc-guide.md, section 2.
export const FEWEST_OPTIONS = 2;
const MOST_OPTIONS = 5;

export function optionCountWarnings(design: Design): DesignWarning[] {
    return design.obstacles
        .filter(({ options }) => options.length < FEWEST_OPTIONS || options.length > MOST_OPTIONS)
        .map(({ id, options }) =>
            warning('obstacleOptionCount', id, {
                count: options.length,
                minimum: FEWEST_OPTIONS,
                maximum: MOST_OPTIONS,
            }),
        );
}

/** A complication or an opportunity resolves by a check or by its automatic result, never both and never neither. */
export function resolutionWarnings(design: Design): DesignWarning[] {
    return [...design.complications, ...design.opportunities].flatMap(({ id, options, automaticResult }) => {
        const hasCheck = options.length > 0;
        if (hasCheck && automaticResult) return [warning('automaticResultWithCheck', id, { options: options.length })];
        if (!hasCheck && !automaticResult) return [warning('noCheckOrAutomaticResult', id, {})];
        return [];
    });
}

/** Only a check can succeed, so an opportunity that repeats until it succeeds needs one. */
export function untilSuccessWarnings(design: Design): DesignWarning[] {
    return design.opportunities
        .filter(({ availability, options }) => availability === 'untilSuccess' && options.length === 0)
        .map(({ id }) => warning('untilSuccessWithoutCheck', id, {}));
}

/**
 * A plain result button records a result on the obstacle, not on an option. So a condition that waits for a success
 * on a named option, or a trigger that waits for a critical failure on one, may never see it, wherever in the design
 * it sits. One warning for each named option an element depends on. An option the design lacks is left to the
 * warning about the missing reference.
 */
export function dependsOnNamedOptionWarnings(design: Design): DesignWarning[] {
    const isDefined = definedIn(design);
    const once = new Map<string, DesignWarning>();
    for (const reference of references(design)) {
        const { from = NO_ELEMENT, id, option } = reference;
        if (option === undefined || !isDefined(reference)) continue;
        const dependency = warning('dependsOnNamedOption', from, { element: id, option });
        once.set(`${from}:${id}:${option}`, once.get(`${from}:${id}:${option}`) ?? dependency);
    }
    return [...once.values()];
}
