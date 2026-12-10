import type { Design } from '../schema/design';
import { type ElementReference, checkedElements, elementIds } from '../elements';
import { references } from '../fields/references';
import { type DesignWarning, warning } from './warnings';

/** The element a warning about a pointer names. A pointer outside every element has none to name. */
export const NO_ELEMENT = '';

/** Ids that point at nothing: no element of the expected kind has the id, or the element has no such option. */
export function referenceWarnings(design: Design): DesignWarning[] {
    const ids = elementIds(design);
    const optionIds = new Map(
        checkedElements(design).map(({ id, options }) => [id, options.map((option) => option.id)]),
    );

    const missing = (from: string, { expected, id, option }: ElementReference): DesignWarning[] => {
        if (!expected.some((kind) => ids[kind].includes(id)))
            return [warning('unknownReference', from, { expected, id })];
        if (option === undefined || optionIds.get(id)?.includes(option)) return [];
        return [warning('unknownOption', from, { element: id, option })];
    };

    return references(design).flatMap((reference) => missing(reference.from ?? NO_ELEMENT, reference));
}
