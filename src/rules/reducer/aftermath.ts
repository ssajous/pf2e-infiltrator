import { hasReached } from '../awareness';
import { totalAp } from './awareness';
import { isComplete, isOvercome } from './progress';
import type { Replay } from './replay';
import { settle } from './settle';
import type { Change } from './state';
import { fireTriggers } from './triggers';

/** Where a run stands, to tell what an event newly brought about. */
interface Standing {
    overcome: Set<string>;
    complete: Set<string>;
    highestTotalAp: number;
    totalAp: number;
    round: number;
}

/** Before a run opens: nothing is overcome, no total has been reached, not even 0, and no round has begun. */
export const NOTHING_YET: Standing = {
    overcome: new Set(),
    complete: new Set(),
    highestTotalAp: -1,
    totalAp: -1,
    round: 0,
};

function standingOf(replay: Replay): Standing {
    const { design, ledger } = replay;
    const ids = <Element extends { id: string }>(elements: Element[]) => new Set(elements.map(({ id }) => id));
    return {
        overcome: ids(design.obstacles.filter((obstacle) => isOvercome(replay, obstacle))),
        complete: ids(design.objectives.filter((objective) => isComplete(replay, objective))),
        highestTotalAp: ledger.highestTotalAp,
        totalAp: totalAp(ledger),
        round: ledger.round,
    };
}

const added = (now: Set<string>, then: Set<string>): string[] => [...now].filter((id) => !then.has(id));

/**
 * Everything that follows from what just happened, in this order: conditions that have come to hold complete what
 * they complete, the entry notes what was newly achieved, and the design's triggers fire. Returns where the run
 * stands now.
 */
export function followThrough(replay: Replay, before: Standing): Standing {
    settle(replay);
    const after = standingOf(replay);
    const reached = replay.track
        .filter(({ from }) => hasReached(after, from) && !hasReached(before, from))
        .map(({ id }) => id);
    replay.changes.push(
        ...added(after.overcome, before.overcome).map((obstacle): Change => ({ kind: 'obstacleOvercome', obstacle })),
        ...added(after.complete, before.complete).map((objective): Change => ({
            kind: 'objectiveComplete',
            objective,
        })),
        ...reached.map((threshold): Change => ({ kind: 'thresholdReached', threshold })),
    );
    fireTriggers(replay, {
        ...(replay.event && { event: replay.event }),
        reached,
        totalAp: [before.totalAp, after.totalAp],
        round: [before.round, after.round],
    });
    return after;
}
