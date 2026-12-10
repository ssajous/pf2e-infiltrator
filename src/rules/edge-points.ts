import { elementIds } from './elements';
import type { Degree } from './schema/common';
import type { Design } from './schema/design';
import type { EdgePoint } from './schema/edge-points';

type EdgePointKind = EdgePoint['kind'];

/**
 * The result to press once an Edge Point is spent. A good one turns the failed check into a success (GM Core pg. 196
 * to 199, Edge Points, https://2e.aonprd.com/Rules.aspx?ID=3070). The poisoned kinds are this module's: a dud does
 * nothing, so there is nothing to press; a cursed one makes the check a critical failure; a leaky one works, and
 * costs hidden Awareness Points besides.
 */
const SPEND_SUGGESTS: Record<EdgePointKind, Degree | undefined> = {
    good: 'success',
    dud: undefined,
    cursed: 'criticalFailure',
    leaky: 'success',
};

export const spendSuggests = ({ kind }: Pick<EdgePoint, 'kind'>): Degree | undefined => SPEND_SUGGESTS[kind];

/** Every kind but a good one is poisoned: it looks the same to the players and is not what it seems. */
export const isPoisoned = ({ kind }: Pick<EdgePoint, 'kind'>): boolean => kind !== 'good';

/**
 * Whether an Edge Point is meant for a check on this obstacle or complication. A restriction that names targets
 * limits it to them; one that is only words leaves the judgement to the GM. It is a hint and never stops a spend.
 */
export function isUsableOn({ restriction }: Pick<EdgePoint, 'restriction'>, element: string): boolean {
    const targets = restriction?.targets ?? [];
    return targets.length === 0 || targets.includes(element);
}

const FALLBACK_LIBRARY_ID = 'edge-point';

/** An id in the shape design ids take, made from a name: its letters and digits in lower case, joined by hyphens. */
function idFromName(name: string): string {
    const words =
        name
            .toLowerCase()
            .replace(/'/g, '')
            .match(/[a-z0-9]+/g) ?? [];
    return words.join('-') || FALLBACK_LIBRARY_ID;
}

// Every element id of a design shares one namespace, so the new entry must not take the id of any element.
function freeId(design: Design, wanted: string): string {
    const taken = new Set(Object.values(elementIds(design)).flat());
    if (!taken.has(wanted)) return wanted;
    for (let copy = 2; ; copy += 1) {
        if (!taken.has(`${wanted}-${copy}`)) return `${wanted}-${copy}`;
    }
}

/**
 * The design with an Edge Point added to its library, and the id the new entry got. The design given is not
 * changed. A design that is imported again replaces the library, so the entry lasts only if the author also adds it
 * to the source file.
 */
export function saveToLibrary(design: Design, edgePoint: EdgePoint): { design: Design; id: string } {
    const id = freeId(design, idFromName(edgePoint.name));
    return { design: { ...design, edgeLibrary: [...design.edgeLibrary, { id, ...edgePoint }] }, id };
}
