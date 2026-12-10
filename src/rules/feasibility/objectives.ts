import { byKind } from '../kinds';
import { resolveScaled } from '../scaled';
import type { Completion, Objective } from '../schema/objectives';
import { type ObstacleEstimate, ipInFull } from './obstacles';

/** Checks the estimate counts on one obstacle for an objective, which an IP target may only partly need. */
interface CountedChecks {
    obstacle: ObstacleEstimate;
    checks: number;
}

interface Tally {
    /** Whether the obstacles offered can complete the objective at all, for this party. */
    reachable: boolean;
    counted: CountedChecks[];
}

const inFull = (obstacles: ObstacleEstimate[]): CountedChecks[] =>
    obstacles.map((obstacle) => ({ obstacle, checks: obstacle.checks }));

// The estimate's own rule (`cheapestObstaclesFirst`): where the completion asks for some of the obstacles (`pickN`,
// `eachPcAnyOne`), the party takes the ones that cost it fewest checks. The guide reads each obstacle at the option
// the players are likely to pick, their strongest (dc-guide.md section 4); taking the cheapest obstacles is the same
// assumption one step up.
const fewestChecksFirst = (obstacles: ObstacleEstimate[]): ObstacleEstimate[] =>
    [...obstacles].sort((first, second) => first.checks - second.checks);

// The estimate's own rule (`fastestIpTowardTarget`): toward an IP target the party works on the obstacles that earn
// most IP a check, which is not always the ones that take fewest checks in all.
const mostIpPerCheckFirst = (obstacles: ObstacleEstimate[]): ObstacleEstimate[] =>
    [...obstacles].sort((first, second) => second.rates.ip - first.rates.ip);

/**
 * Every required obstacle in full, then the IP still short of the target from the obstacles that earn it fastest.
 * The estimate's own rule (`obstaclesCountedInPart`): the last obstacle counts only for the IP still needed, at its
 * rate, although at the table the party would overcome it or leave it.
 */
function towardTarget(target: number, required: ObstacleEstimate[], others: ObstacleEstimate[]): Tally {
    const counted = inFull(required);
    let short = target - required.reduce((sum, obstacle) => sum + ipInFull(obstacle), 0);
    for (const obstacle of mostIpPerCheckFirst(others)) {
        if (short <= 0) break;
        const ip = Math.min(short, ipInFull(obstacle));
        counted.push({ obstacle, checks: ip / obstacle.rates.ip });
        short -= ip;
    }
    return { reachable: short <= 0, counted };
}

const tallyByCompletion = byKind<Completion, [obstacles: ObstacleEstimate[], partySize: number], Tally>({
    allObstacles: (_completion, obstacles) => ({ reachable: obstacles.length > 0, counted: inFull(obstacles) }),
    ipTarget: ({ target, required }, obstacles, partySize) => {
        const isRequired = ({ obstacle }: ObstacleEstimate) => required.includes(obstacle);
        return towardTarget(
            resolveScaled(target, partySize),
            obstacles.filter(isRequired),
            obstacles.filter((obstacle) => !isRequired(obstacle)),
        );
    },
    pickN: ({ count }, obstacles) => ({
        reachable: obstacles.length >= count,
        counted: inFull(fewestChecksFirst(obstacles).slice(0, count)),
    }),
    // Each PC takes the individual obstacle that costs a PC fewest checks, which is the one with the fewest in all.
    eachPcAnyOne: (_completion, obstacles, partySize) => {
        const individual = obstacles.filter(({ scope }) => scope === 'individual');
        const cheapest = fewestChecksFirst(individual).slice(0, 1);
        return { reachable: cheapest.length > 0 && partySize > 0, counted: inFull(cheapest) };
    },
});

export interface ObjectiveEstimate {
    objective: string;
    completion: Completion['kind'];
    /** The chosen start option skips it, so it costs nothing. */
    skipped: boolean;
    reachable: boolean;
    checks: number;
    /** The AP those checks are expected to add, each at its obstacle's rate. */
    ap: number;
    /** The obstacles counted, in the order the estimate took them. */
    obstacles: string[];
}

export function objectiveEstimate(
    objective: Objective,
    estimates: ReadonlyMap<string, ObstacleEstimate>,
    partySize: number,
    skipped: boolean,
): ObjectiveEstimate {
    const obstacles = objective.obstacles.flatMap((id) => estimates.get(id) ?? []);
    const { reachable, counted } = tallyByCompletion(objective.completion, obstacles, partySize);
    const used = skipped ? [] : counted;
    return {
        objective: objective.id,
        completion: objective.completion.kind,
        skipped,
        reachable,
        checks: used.reduce((sum, { checks }) => sum + checks, 0),
        ap: used.reduce((sum, { obstacle, checks }) => sum + checks * obstacle.rates.ap, 0),
        obstacles: used.map(({ obstacle }) => obstacle.obstacle),
    };
}
