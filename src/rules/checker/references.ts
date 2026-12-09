import { conditionParts } from '../conditions';
import { byKind } from '../kinds';
import type { CheckOption, Result, Results } from '../schema/checks';
import type { Complication, Trigger } from '../schema/complications';
import type { Condition } from '../schema/conditions';
import type { Design } from '../schema/design';
import type { EdgePoint, LibraryEdgePoint } from '../schema/edge-points';
import type { Effect } from '../schema/effects';
import type { Completion, Objective } from '../schema/objectives';
import type { Obstacle } from '../schema/obstacles';
import type { Opportunity } from '../schema/opportunities';
import type { Activity } from '../schema/preparation';
import type { Timer } from '../schema/timers';
import { CHECKED_KINDS, type ElementKind, checkedElements, elementIds } from './elements';
import { type DesignWarning, warning } from './warnings';

/** An id that must name an element of one of the `expected` kinds, and an option of that element when one is given. */
interface Target {
    expected: readonly ElementKind[];
    id: string;
    option?: string;
}

const NO_TARGETS: Target[] = [];
const none = (): Target[] => NO_TARGETS;
const targets = (kind: ElementKind, ids: string[]): Target[] => ids.map((id) => ({ expected: [kind], id }));

// Combinators point at nothing themselves. Their parts are visited one by one.
const conditionTargets = byKind<Condition, [], Target[]>({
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

// An Edge Point is spent on a check to overcome an obstacle or a complication (GM Core pg. 196 to 199,
// https://2e.aonprd.com/Rules.aspx?ID=3070), so those are what a restriction can name.
const SPENDABLE_ON = ['obstacle', 'complication'] as const satisfies ElementKind[];

const restrictionTargets = ({ restriction }: EdgePoint): Target[] =>
    (restriction?.targets ?? []).map((id) => ({ expected: SPENDABLE_ON, id }));

const effectTargets = byKind<Effect, [], Target[]>({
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

const triggerTargets = byKind<Trigger, [], Target[]>({
    thresholdFirstReached: ({ threshold }) => targets('threshold', [threshold]),
    thresholdEveryTime: ({ threshold }) => targets('threshold', [threshold]),
    criticalFailure: ({ obstacle, option }) => [{ expected: ['obstacle'], id: obstacle, option }],
    round: none,
});

const completionTargets = byKind<Completion, [], Target[]>({
    allObstacles: none,
    ipTarget: ({ required }) => targets('obstacle', required),
    pickN: none,
    eachPcAnyOne: none,
});

/** Everything one element points at, in the three forms a design writes it. */
interface Pointers {
    from: string;
    targets?: Target[];
    conditions?: (Condition | undefined)[];
    effects?: Effect[];
}

/** What the check options and results of an element point at. */
function checkPointers(checked: { options: CheckOption[]; results: Results; automaticResult?: Result }) {
    const { options, results, automaticResult } = checked;
    return {
        conditions: options.flatMap((option) => [option.closedWhen, ...option.dcOverrides.map(({ when }) => when)]),
        effects: [
            ...Object.values(results).flatMap((result) => result.effects),
            ...(automaticResult?.effects ?? []),
            ...options.flatMap((option) => option.onSuccess),
        ],
    };
}

function startOptionPointers({ id, setFlags, skipObjectives }: Design['startOptions'][number]): Pointers {
    const flags = setFlags.map(({ flag }) => flag);
    return { from: id, targets: [...targets('flag', flags), ...targets('objective', skipObjectives)] };
}

const effectPointers = ({ id, effects }: { id: string; effects: Effect[] }): Pointers => ({ from: id, effects });

function objectivePointers({ id, obstacles, completion, autoComplete }: Objective): Pointers {
    return {
        from: id,
        targets: [...targets('obstacle', obstacles), ...completionTargets(completion)],
        conditions: [autoComplete],
    };
}

function obstaclePointers(obstacle: Obstacle): Pointers {
    const { conditions, effects } = checkPointers(obstacle);
    const { id, requirements, closedWhen, autoComplete } = obstacle;
    return {
        from: id,
        conditions: [requirements.condition, closedWhen, autoComplete?.when, ...conditions],
        effects: [...(autoComplete?.effects ?? []), ...effects],
    };
}

function complicationPointers(complication: Complication): Pointers {
    const { conditions, effects } = checkPointers(complication);
    return {
        from: complication.id,
        targets: complication.triggers.flatMap((trigger) => triggerTargets(trigger)),
        conditions: [complication.onlyIf, ...conditions],
        effects,
    };
}

/** For opportunities and preparation activities, which are both gated by requirements. */
function requirementPointers(element: Opportunity | Activity): Pointers {
    const { conditions, effects } = checkPointers(element);
    return { from: element.id, conditions: [element.requirements.condition, ...conditions], effects };
}

function timerPointers({ id, effects, startsWhen }: Timer): Pointers {
    return { from: id, targets: startsWhen ? targets('threshold', [startsWhen.threshold]) : NO_TARGETS, effects };
}

const edgePointPointers = (edgePoint: LibraryEdgePoint): Pointers => ({
    from: edgePoint.id,
    targets: restrictionTargets(edgePoint),
});

function pointers(design: Design): Pointers[] {
    return [
        ...design.startOptions.map(startOptionPointers),
        ...design.awareness.reasons.map(effectPointers),
        ...design.objectives.map(objectivePointers),
        ...design.obstacles.map(obstaclePointers),
        ...design.complications.map(complicationPointers),
        ...design.opportunities.map(requirementPointers),
        ...design.timers.map(timerPointers),
        ...design.edgeLibrary.map(edgePointPointers),
        ...design.preparation.extraDays.map(effectPointers),
        ...design.preparation.activities.map(requirementPointers),
    ];
}

function allTargets({ targets = [], conditions = [], effects = [] }: Pointers): Target[] {
    const written = conditions.filter((condition) => condition !== undefined);
    return [
        ...targets,
        ...written.flatMap(conditionParts).flatMap((part) => conditionTargets(part)),
        ...effects.flatMap((effect) => effectTargets(effect)),
    ];
}

/** Ids that point at nothing: no element of the expected kind has the id, or the element has no such option. */
export function referenceWarnings(design: Design): DesignWarning[] {
    const ids = elementIds(design);
    const optionIds = new Map(
        checkedElements(design).map(({ id, options }) => [id, options.map((option) => option.id)]),
    );

    const missing = (from: string, { expected, id, option }: Target): DesignWarning[] => {
        if (!expected.some((kind) => ids[kind].includes(id)))
            return [warning('unknownReference', from, { expected, id })];
        if (option === undefined || optionIds.get(id)?.includes(option)) return [];
        return [warning('unknownOption', from, { element: id, option })];
    };

    return pointers(design).flatMap((element) =>
        allTargets(element).flatMap((target) => missing(element.from, target)),
    );
}
