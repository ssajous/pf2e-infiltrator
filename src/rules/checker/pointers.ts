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
import { type ElementKind, type ElementMappers, mapElements } from '../elements';

/** An id that must name an element of one of the `expected` kinds, and an option of that element when one is given. */
export interface Target {
    expected: readonly ElementKind[];
    id: string;
    option?: string;
}

const NO_TARGETS: Target[] = [];
export const none = (): Target[] => NO_TARGETS;
export const targets = (kind: ElementKind, ids: string[]): Target[] => ids.map((id) => ({ expected: [kind], id }));

// An Edge Point is spent on a check to overcome an obstacle or a complication (GM Core pg. 196 to 199,
// https://2e.aonprd.com/Rules.aspx?ID=3070), so those are what a restriction can name.
const SPENDABLE_ON = ['obstacle', 'complication'] as const satisfies ElementKind[];

export const restrictionTargets = ({ restriction }: EdgePoint): Target[] =>
    (restriction?.targets ?? []).map((id) => ({ expected: SPENDABLE_ON, id }));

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

/** What one element points at, in the three forms a design writes it. */
interface Pointing {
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

function startOptionPointers({ id, setFlags, skipObjectives }: Design['startOptions'][number]): Pointing {
    const flags = setFlags.map(({ flag }) => flag);
    return { from: id, targets: [...targets('flag', flags), ...targets('objective', skipObjectives)] };
}

const effectPointers = ({ id, effects }: { id: string; effects: Effect[] }): Pointing => ({ from: id, effects });

function objectivePointers({ id, obstacles, completion, autoComplete }: Objective): Pointing {
    return {
        from: id,
        targets: [...targets('obstacle', obstacles), ...completionTargets(completion)],
        conditions: [autoComplete],
    };
}

function obstaclePointers(obstacle: Obstacle): Pointing {
    const { conditions, effects } = checkPointers(obstacle);
    const { id, requirements, closedWhen, autoComplete } = obstacle;
    return {
        from: id,
        conditions: [requirements.condition, closedWhen, autoComplete?.when, ...conditions],
        effects: [...(autoComplete?.effects ?? []), ...effects],
    };
}

function complicationPointers(complication: Complication): Pointing {
    const { conditions, effects } = checkPointers(complication);
    return {
        from: complication.id,
        targets: complication.triggers.flatMap((trigger) => triggerTargets(trigger)),
        conditions: [complication.onlyIf, ...conditions],
        effects,
    };
}

/** For opportunities and preparation activities, which are both gated by requirements. */
function requirementPointers(element: Opportunity | Activity): Pointing {
    const { conditions, effects } = checkPointers(element);
    return { from: element.id, conditions: [element.requirements.condition, ...conditions], effects };
}

function timerPointers({ id, effects, startsWhen }: Timer): Pointing {
    return { from: id, targets: startsWhen ? targets('threshold', [startsWhen.threshold]) : NO_TARGETS, effects };
}

const edgePointPointers = (edgePoint: LibraryEdgePoint): Pointing => ({
    from: edgePoint.id,
    targets: restrictionTargets(edgePoint),
});

const pointsAtNothing = ({ id }: { id: string }): Pointing => ({ from: id });

const pointersByKind: ElementMappers<Pointing> = {
    flag: pointsAtNothing,
    startOption: startOptionPointers,
    band: pointsAtNothing,
    threshold: pointsAtNothing,
    reason: effectPointers,
    objective: objectivePointers,
    obstacle: obstaclePointers,
    complication: complicationPointers,
    opportunity: requirementPointers,
    timer: timerPointers,
    edgePoint: edgePointPointers,
    extraDay: effectPointers,
    activity: requirementPointers,
};

/** Everything one element points at. `conditions` lists every condition it wrote and every condition nested in them. */
export interface Pointers {
    from: string;
    targets: Target[];
    conditions: Condition[];
    effects: Effect[];
}

export function pointers(design: Design): Pointers[] {
    return mapElements(design, pointersByKind).map(({ from, targets = [], conditions = [], effects = [] }) => ({
        from,
        targets,
        conditions: conditions.filter((condition) => condition !== undefined).flatMap(conditionParts),
        effects,
    }));
}
