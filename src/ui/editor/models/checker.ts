import type { FieldPath } from '../../../rules/editing';
import type { NavigationModel } from './navigation';

/** A design check warning, worded, with the element of the navigation it is about. */
export interface WarningLink {
    /** The id of its line, so that focus comes back to it after a redraw. */
    domId: string;
    message: string;
    /** None when no element the navigation lists holds what the warning names. */
    path?: FieldPath;
}

/** A warning as the checker gives it, with its words. */
interface WordedWarning {
    elementId: string;
    message: string;
}

/** The design check panel: each warning, linked to the element that holds what it is about. */
export function warningLinks(
    warnings: WordedWarning[],
    navigation: Pick<NavigationModel, 'holderOf'>,
    domIdOf: (index: number) => string,
): WarningLink[] {
    return warnings.map(({ elementId, message }, index) => {
        const path = navigation.holderOf.get(elementId);
        return { domId: domIdOf(index), message, ...(path !== undefined && { path }) };
    });
}

/** The ids the checker has something to say about, which the navigation and the form mark. */
export const warnedIds = (warnings: Pick<WordedWarning, 'elementId'>[]): Set<string> =>
    new Set(warnings.map(({ elementId }) => elementId));
