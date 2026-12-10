import type { Degree } from './schema/common';
import type { GroupScoringRule } from './schema/complications';

/** Which share of the PCs who rolled succeeded. Every count falls in exactly one share. */
export function successShare(successes: number, rollers: number): GroupScoringRule['successes'] {
    if (successes === 0) return 'none';
    if (successes * 2 > rollers) return 'moreThanHalf';
    if (successes * 2 === rollers) return 'exactlyHalf';
    return 'fewerThanHalf';
}

/** The one degree a group-scored check comes to, or nothing when the design has no rule for the share. */
export function groupDegree(rules: GroupScoringRule[], successes: number, rollers: number): Degree | undefined {
    const share = successShare(successes, rollers);
    return rules.find((rule) => rule.successes === share)?.degree;
}
