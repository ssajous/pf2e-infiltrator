import { type ConditionFacts, evaluateCondition } from '../conditions';
import { applyEffects } from './effects';
import { isComplete, isOvercome } from './progress';
import type { Replay } from './replay';
import type { Change } from './state';

function autoCompleteWhatHolds(replay: Replay, facts: ConditionFacts): boolean {
    const { design, ledger } = replay;
    const before = ledger.autoCompleted.size;
    for (const { id, autoComplete } of design.obstacles) {
        if (!autoComplete || ledger.autoCompleted.has(id) || !evaluateCondition(autoComplete.when, facts)) continue;
        ledger.autoCompleted.add(id);
        applyEffects(replay, autoComplete.effects);
    }
    for (const { id, autoComplete } of design.objectives) {
        if (autoComplete && evaluateCondition(autoComplete, facts)) ledger.autoCompleted.add(id);
    }
    return ledger.autoCompleted.size > before;
}

/**
 * Completes every obstacle and objective whose `autoComplete` has come to hold. The effects of one can make the
 * condition of another hold, so it repeats until nothing more completes. Each completes once and stays complete,
 * because its effects cannot be taken back.
 */
export function settle(replay: Replay, facts: ConditionFacts): void {
    while (autoCompleteWhatHolds(replay, facts));
}

/** What a run has achieved so far, to tell what an event newly achieved. */
export interface Milestones {
    overcome: Set<string>;
    complete: Set<string>;
    highestTotalAp: number;
}

export function milestonesOf(replay: Replay): Milestones {
    const { design, ledger } = replay;
    const ids = <Element extends { id: string }>(elements: Element[]) => new Set(elements.map(({ id }) => id));
    return {
        overcome: ids(design.obstacles.filter((obstacle) => isOvercome(replay, obstacle))),
        complete: ids(design.objectives.filter((objective) => isComplete(replay, objective))),
        highestTotalAp: ledger.highestTotalAp,
    };
}

/** The obstacles newly overcome, the objectives newly complete and the thresholds reached for the first time. */
export function newMilestones({ track }: Replay, before: Milestones, after: Milestones): Change[] {
    const added = (now: Set<string>, then: Set<string>) => [...now].filter((id) => !then.has(id));
    return [
        ...added(after.overcome, before.overcome).map((obstacle): Change => ({ kind: 'obstacleOvercome', obstacle })),
        ...added(after.complete, before.complete).map((objective): Change => ({
            kind: 'objectiveComplete',
            objective,
        })),
        ...track
            .filter(({ from }) => from > before.highestTotalAp && from <= after.highestTotalAp)
            .map(({ id }): Change => ({ kind: 'thresholdReached', threshold: id })),
    ];
}
