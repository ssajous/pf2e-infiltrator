import { evaluateCondition } from '../conditions';
import { autoCompleteEffects } from '../effect-lists';
import { applyEffects } from './effects';
import type { Replay } from './replay';

function autoCompleteWhatHolds(replay: Replay): boolean {
    const { design, ledger, facts } = replay;
    const { autoCompletedObstacles: obstacles, autoCompletedObjectives: objectives } = ledger;
    const before = obstacles.size + objectives.size;
    for (const obstacle of design.obstacles) {
        const { id, autoComplete } = obstacle;
        if (!autoComplete || obstacles.has(id) || !evaluateCondition(autoComplete.when, facts)) continue;
        obstacles.add(id);
        applyEffects(replay, autoCompleteEffects(obstacle));
    }
    for (const { id, autoComplete } of design.objectives) {
        if (autoComplete && evaluateCondition(autoComplete, facts)) objectives.add(id);
    }
    return obstacles.size + objectives.size > before;
}

/**
 * Completes every obstacle and objective whose `autoComplete` has come to hold. The effects of one can make the
 * condition of another hold, so it repeats until nothing more completes. Each completes once and stays complete,
 * because its effects cannot be taken back.
 */
export function settle(replay: Replay): void {
    while (autoCompleteWhatHolds(replay));
}
