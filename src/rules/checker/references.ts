import type { Design } from '../schema/design';
import { definedIn } from '../elements';
import { type Reference, references } from '../fields/references';
import { type DesignWarning, warning } from './warnings';

/** The element a warning about a pointer names. A pointer outside every element has none to name. */
export const NO_ELEMENT = '';

/** Ids that point at nothing: no element of the expected kind has the id, or the element has no such option. */
export function referenceWarnings(design: Design): DesignWarning[] {
    const isDefined = definedIn(design);
    const missing = ({ from = NO_ELEMENT, expected, id, option }: Reference): DesignWarning[] => {
        if (!isDefined({ expected, id })) return [warning('unknownReference', from, { expected, id })];
        if (option === undefined || isDefined({ expected, id, option })) return [];
        return [warning('unknownOption', from, { element: id, option })];
    };
    return references(design).flatMap(missing);
}
