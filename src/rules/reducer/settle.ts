import { type ConditionFacts, evaluateCondition } from '../conditions';
import { applyEffects } from './effects';
import type { Replay } from './replay';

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
