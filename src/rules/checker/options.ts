import type { Design } from '../schema/design';
import { pointers } from './pointers';
import { type DesignWarning, warning } from './warnings';

// Every obstacle offers 2 to 5 ways through: the pattern across published infiltrations recorded in the
// pf2e-infiltration skill's dc-guide.md, section 2.
const FEWEST_OPTIONS = 2;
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

/**
 * A plain result button records a success on the obstacle, not on an option, so a condition that waits for a success
 * on a named option may never see it, wherever in the design the condition sits. One warning for each named option an
 * element waits for.
 */
export function dependsOnNamedOptionWarnings(design: Design): DesignWarning[] {
    return pointers(design).flatMap(({ from, conditions }) => {
        const named = conditions.filter((condition) => condition.kind === 'successOnOption');
        const once = new Map(named.map(({ element, option }) => [`${element}:${option}`, { element, option }]));
        return [...once.values()].map((dependency) => warning('dependsOnNamedOption', from, dependency));
    });
}
