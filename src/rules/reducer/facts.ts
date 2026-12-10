import type { ConditionFacts } from '../conditions';
import { bandStart, hasReached, totalAp } from './awareness';
import { isComplete, isOvercome } from './progress';
import { type Replay, pairKey } from './replay';

// Preparation results are in the log but not replayed, so no activity is known to have succeeded.
const NO_ACTIVITY_HAS_SUCCEEDED = (): boolean => false;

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
        bandReached: (band) => reached(bandStart(replay, band)),
        thresholdReached: (threshold) => reached(track.find(({ id }) => id === threshold)?.from),
        activitySucceeded: NO_ACTIVITY_HAS_SUCCEEDED,
        get round() {
            return ledger.round;
        },
        // Spending is not replayed yet, so every Edge Point held counts as unspent.
        get unspentEdgePoints() {
            return ledger.edgePoints.length;
        },
    };
}

/** Gives a newly opened replay its facts. They read the replay they belong to, so they are built over it. */
export function withFacts(opened: Omit<Replay, 'facts'>): Replay {
    const replay = opened as Replay;
    replay.facts = factsOf(replay);
    return replay;
}
