import type { ElementReference } from '../elements';
import type { Design } from '../schema/design';
import { describeDesignFields } from './index';
import { type Visit, visitFields } from './walk';

/** An id in a design that names another element, and where it is written. */
export interface Reference extends ElementReference {
    /** The element the pointer is written in. None for a pointer that sits in no element. */
    from?: string;
    /** Where the id is in the design. */
    path: PropertyKey[];
    /** Where the id of the option is, when the reference names one. */
    optionPath?: PropertyKey[];
}

/** The option a pointer is narrowed to: the field beside it that names an option of what it points at. */
function optionBeside({ name, beside }: Visit): { name: string; id: string } | undefined {
    for (const [other, field] of Object.entries(beside?.fields ?? {})) {
        const id = beside?.value[other];
        if (field.control === 'optionPointer' && field.element === name && typeof id === 'string') {
            return { name: other, id };
        }
    }
    return undefined;
}

/**
 * Every id in a design that points at another element, in the order the design writes them. The schema says which
 * fields those are (`pointerTo` and `optionOf`), so a pointer field added to the schema is found here, and so by
 * the checker, the editor and a rename, with nothing else to keep in step.
 */
export function references(design: Design): Reference[] {
    const found: Reference[] = [];
    visitFields(describeDesignFields(), design, (visit) => {
        const { shape, value, path, within } = visit;
        if (shape.control !== 'pointer' || typeof value !== 'string') return;
        const from = within.filter(({ owner }) => owner !== 'option').at(-1)?.id;
        const option = optionBeside(visit);
        found.push({
            expected: shape.to,
            id: value,
            path,
            ...(from !== undefined && { from }),
            ...(option && { option: option.id, optionPath: [...path.slice(0, -1), option.name] }),
        });
    });
    return found;
}
