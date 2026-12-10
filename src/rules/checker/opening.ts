import type { Party } from '../party';
import { reduce } from '../reducer';
import type { Design } from '../schema/design';
import { type DesignWarning, warning } from './warnings';

// What already holds when a run opens depends on no level, so any will do.
const ANY_LEVEL = 1;

const partyOf = (size: number): Party => ({
    members: Array.from({ length: size }, (_, index) => ({ id: `pc${index + 1}`, name: '' })),
    level: ANY_LEVEL,
});

/**
 * Edge Points the design grants when a run opens, before any event. Only an event can record what it granted, so
 * such an Edge Point has no record: it follows the design, and changes or goes when the design is imported again
 * with its library entry or its grant effect edited, which one that an event granted does not. The run is opened
 * here to find them, so every way the design can bring one about counts.
 */
export function openingGrantWarnings(design: Design, partySize: number): DesignWarning[] {
    return reduce(design, partyOf(partySize), {}).edgePoints.flatMap(({ origin, edgePoint }) =>
        origin ? [warning('grantAtOpening', origin.element, { edgePoint: edgePoint.name })] : [],
    );
}
