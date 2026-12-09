import type { Design } from '../schema/design';
import { checkedElements, elementIds } from '../elements';
import { type DesignWarning, warning } from './warnings';

/** How often each id that appears more than once appears, in order of first appearance. */
function repeated(ids: string[]): [id: string, count: number][] {
    const counts = new Map<string, number>();
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
    return [...counts].filter(([, count]) => count > 1);
}

// Element ids share one namespace across kinds: the run, the cards and the roll options refer to an element by its id
// alone. Option ids only need to be unique inside their element, because they are always named together with it.
export function duplicateIdWarnings(design: Design): DesignWarning[] {
    const elements = repeated(Object.values(elementIds(design)).flat()).map(([id, count]) =>
        warning('duplicateId', id, { count }),
    );
    const options = checkedElements(design).flatMap((element) =>
        repeated(element.options.map(({ id }) => id)).map(([option, count]) =>
            warning('duplicateOptionId', element.id, { option, count }),
        ),
    );
    return [...elements, ...options];
}
