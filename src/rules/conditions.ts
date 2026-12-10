import { byKind } from './kinds';
import type { Condition } from './schema/conditions';

/** What a condition can ask about a run. The reducer answers from the state it has built so far. */
export interface ConditionFacts {
    /** The flag's current value. */
    flagValue(flag: string): boolean;
    obstacleOvercome(obstacle: string): boolean;
    objectiveComplete(objective: string): boolean;
    /** A success or critical success was recorded on the obstacle, whichever option was rolled. */
    successOnObstacle(obstacle: string): boolean;
    /** A success or critical success was recorded on the element by a result that named this option. */
    successOnOption(element: string, option: string): boolean;
    /** Visible and hidden Awareness Points together. */
    totalAp: number;
    /** The total has been at or above the band's start at some point in the run, even if it has dropped since. */
    bandReached(band: string): boolean;
    /** The total has been at or above the threshold at some point in the run, even if it has dropped since. */
    thresholdReached(threshold: string): boolean;
    /** The activity got a success or critical success, by its real degree and not the one the players were shown. */
    activitySucceeded(activity: string): boolean;
    round: number;
    /** Edge Points the party holds and has not spent, poisoned ones included. */
    unspentEdgePoints: number;
}

const evaluateKind = byKind<Condition, [facts: ConditionFacts], boolean>({
    flag: ({ flag, value }, facts) => facts.flagValue(flag) === value,
    obstacleOvercome: ({ obstacle }, facts) => facts.obstacleOvercome(obstacle),
    objectiveComplete: ({ objective }, facts) => facts.objectiveComplete(objective),
    successOnObstacle: ({ obstacle }, facts) => facts.successOnObstacle(obstacle),
    successOnOption: ({ element, option }, facts) => facts.successOnOption(element, option),
    apAtLeast: ({ ap }, facts) => facts.totalAp >= ap,
    apBelow: ({ ap }, facts) => facts.totalAp < ap,
    bandReached: ({ band }, facts) => facts.bandReached(band),
    thresholdReached: ({ threshold }, facts) => facts.thresholdReached(threshold),
    activitySucceeded: ({ activity }, facts) => facts.activitySucceeded(activity),
    roundAtLeast: ({ round }, facts) => facts.round >= round,
    unspentEdgePoints: ({ equals }, facts) => facts.unspentEdgePoints === equals,
    all: ({ conditions }, facts) => conditions.every((condition) => evaluateCondition(condition, facts)),
    any: ({ conditions }, facts) => conditions.some((condition) => evaluateCondition(condition, facts)),
    not: ({ condition }, facts) => !evaluateCondition(condition, facts),
});

export function evaluateCondition(condition: Condition, facts: ConditionFacts): boolean {
    return evaluateKind(condition, facts);
}

/** The condition and every condition nested inside it. */
export function conditionParts(condition: Condition): Condition[] {
    if (condition.kind === 'not') return [condition, ...conditionParts(condition.condition)];
    if (condition.kind === 'all' || condition.kind === 'any') {
        return [condition, ...condition.conditions.flatMap(conditionParts)];
    }
    return [condition];
}
