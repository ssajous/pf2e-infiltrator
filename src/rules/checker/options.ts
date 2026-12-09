import { conditionParts } from '../conditions';
import type { CheckOption } from '../schema/checks';
import type { Condition } from '../schema/conditions';
import type { Design } from '../schema/design';
import { type CheckedElement, checkedElements } from './elements';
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

const namesAnOption = (condition: Condition | undefined): boolean =>
    condition !== undefined && conditionParts(condition).some((part) => part.kind === 'successOnOption');

function namedOptionWarnings(element: CheckedElement, option: CheckOption): DesignWarning[] {
    const dependsOn = (field: 'dcOverrides' | 'closedWhen') =>
        warning('dependsOnNamedOption', element.id, { option: option.id, field });
    return [
        ...(option.dcOverrides.some(({ when }) => namesAnOption(when)) ? [dependsOn('dcOverrides')] : []),
        ...(namesAnOption(option.closedWhen) ? [dependsOn('closedWhen')] : []),
    ];
}

/**
 * A plain result button records a success on the obstacle, not on an option, so a DC override or a closed option that
 * waits for a success on a named option may never see it.
 */
export function dependsOnNamedOptionWarnings(design: Design): DesignWarning[] {
    return checkedElements(design).flatMap((element) =>
        element.options.flatMap((option) => namedOptionWarnings(element, option)),
    );
}
