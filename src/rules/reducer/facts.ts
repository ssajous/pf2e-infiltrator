import { bandStart, hasReached, thresholdStart } from '../awareness';
import type { ConditionFacts } from '../conditions';
import { totalAp } from './awareness';
import { unspentEdgePoints } from './edge-points';
import { hasSucceeded } from './preparation';
import { isComplete, isOvercome } from './progress';
import { type Replay, pairKey } from './replay';

function factsOf(replay: Replay): ConditionFacts {
    const { ledger, track } = replay;
    const reached = (from: number | undefined): boolean => from !== undefined && hasReached(ledger, from);
    return {
        flagValue: (flag) => ledger.flags.get(flag) ?? false,
        obstacleOvercome: (id) => {
            const obstacle = replay.obstacles.get(id);
            return obstacle !== undefined && isOvercome(replay, obstacle);
        },
        objectiveComplete: (id) => {
            const objective = replay.objectives.get(id);
            return objective !== undefined && isComplete(replay, objective);
        },
        successOnObstacle: (obstacle) => ledger.successes.has(obstacle),
        successOnOption: (element, option) => ledger.successes.has(pairKey(element, option)),
        get totalAp() {
            return totalAp(ledger);
        },
        bandReached: (band) => reached(bandStart(track, band)),
        thresholdReached: (threshold) => reached(thresholdStart(track, threshold)),
        activitySucceeded: (activity) => hasSucceeded(replay, activity),
        get round() {
            return ledger.round;
        },
        get unspentEdgePoints() {
            return unspentEdgePoints(replay).length;
        },
    };
}

/** Gives a newly opened replay its facts. They read the replay they belong to, so they are built over it. */
export function withFacts(opened: Omit<Replay, 'facts'>): Replay {
    const replay = opened as Replay;
    replay.facts = factsOf(replay);
    return replay;
}
