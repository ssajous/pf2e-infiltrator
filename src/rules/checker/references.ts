import { byKind } from '../kinds';
import type { Condition } from '../schema/conditions';
import type { Design } from '../schema/design';
import type { Effect } from '../schema/effects';
import { CHECKED_KINDS, type ElementReference, checkedElements, elementIds } from '../elements';
import { type Pointers, none, pointers, restrictionTargets, targets } from './pointers';
import { type DesignWarning, warning } from './warnings';

// Combinators point at nothing themselves. Their parts are visited one by one.
const conditionTargets = byKind<Condition, [], ElementReference[]>({
    flag: ({ flag }) => targets('flag', [flag]),
    obstacleOvercome: ({ obstacle }) => targets('obstacle', [obstacle]),
    objectiveComplete: ({ objective }) => targets('objective', [objective]),
    successOnObstacle: ({ obstacle }) => targets('obstacle', [obstacle]),
    successOnOption: ({ element, option }) => [{ expected: CHECKED_KINDS, id: element, option }],
    apAtLeast: none,
    apBelow: none,
    bandReached: ({ band }) => targets('band', [band]),
    thresholdReached: ({ threshold }) => targets('threshold', [threshold]),
    activitySucceeded: ({ activity }) => targets('activity', [activity]),
    roundAtLeast: none,
    unspentEdgePoints: none,
    all: none,
    any: none,
    not: none,
});

const effectTargets = byKind<Effect, [], ElementReference[]>({
    ap: none,
    jumpToNextBand: none,
    jumpToBand: ({ band }) => targets('band', [band]),
    ip: ({ obstacle }) => targets('obstacle', [obstacle]),
    grantEdgePoint: ({ edgePoint }) =>
        typeof edgePoint === 'string' ? targets('edgePoint', [edgePoint]) : restrictionTargets(edgePoint),
    startTimer: ({ timer }) => targets('timer', [timer]),
    triggerComplication: ({ complication }) => targets('complication', [complication]),
    setFlag: ({ flag }) => targets('flag', [flag]),
    bonusNote: none,
    encounterNote: none,
});

function allTargets({ targets, conditions, effects }: Pointers): ElementReference[] {
    return [
        ...targets,
        ...conditions.flatMap((condition) => conditionTargets(condition)),
        ...effects.flatMap((effect) => effectTargets(effect)),
    ];
}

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

    return pointers(design).flatMap((element) =>
        allTargets(element).flatMap((target) => missing(element.from, target)),
    );
}
