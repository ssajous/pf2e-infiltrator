import { type TrackThreshold, hasReached, thresholdStart } from '../awareness';
import { byKind } from '../kinds';
import { complicationIpNeeded } from '../obstacle-ip';
import type { Complication, Trigger } from '../schema/complications';
import { type CheckCost, type EstimateContext, checkCost, withinNeed } from './cost';

/** How far the estimate expects the run to get before complications: its AP and its rounds. */
export interface Reach {
    ap: number;
    rounds: number;
    track: TrackThreshold[];
}

const thresholdWithin = (threshold: string, { ap, track }: Reach): boolean => {
    const from = thresholdStart(track, threshold);
    return from !== undefined && hasReached({ highestTotalAp: ap }, from);
};

// The estimate's own rule (`complicationsAtReachedTriggers`), not the guide's: a complication counts in full when the
// expected AP reaches its threshold, and not at all when it does not. The guide only says, under "Targets", that a
// tier at about half of E[AP] is one "nearly every run sees" and one at E[AP] is seen by about half of runs. A round
// trigger counts once the rounds before it are over. A critical failure is not estimated, and a complication without
// a trigger waits for the GM.
const triggerReached = byKind<Trigger, [reach: Reach], boolean>({
    thresholdFirstReached: ({ threshold }, reach) => thresholdWithin(threshold, reach),
    thresholdEveryTime: ({ threshold }, reach) => thresholdWithin(threshold, reach),
    criticalFailure: () => false,
    round: ({ round }, { rounds }) => rounds > round - 1,
});

/** A complication's checks if it happens, read at its best-fit DC as an obstacle is. */
export interface ComplicationEstimate extends CheckCost {
    complication: string;
    /** The checks it takes if it happens. */
    checks: number;
    /** The AP those checks are expected to add. */
    ap: number;
    /** Whether the estimate reaches one of its triggers. */
    expected: boolean;
}

/**
 * The estimate's own rule (`complicationChecksByRollers`): with IP it is worked on like an obstacle; without, one PC
 * rolls once, or every PC rolls once; without a check, nobody rolls.
 */
function checksIfItHappens(complication: Complication, ipPerCheck: number, partySize: number): number {
    if (complication.options.length === 0) return 0;
    const need = complicationIpNeeded(complication, partySize);
    if (need !== undefined) return need / ipPerCheck;
    return complication.rollers.kind === 'onePc' ? 1 : partySize;
}

/**
 * dc-guide.md section 4 counts complication checks into E[AP] ("include complication checks"), each adding AP at the
 * same rate as an obstacle check. That is the only extra the guide describes, so it is the only one the estimate adds.
 */
export function complicationEstimate(
    complication: Complication,
    context: EstimateContext,
    reach: Reach,
): ComplicationEstimate {
    const need = complicationIpNeeded(complication, context.party.members.length) ?? 0;
    const cost = withinNeed(checkCost(complication.options, context), need);
    const checks = checksIfItHappens(complication, cost.rates.ip, context.party.members.length);
    return {
        complication: complication.id,
        ...cost,
        checks,
        ap: checks * cost.rates.ap,
        expected: complication.triggers.some((trigger) => triggerReached(trigger, reach)),
    };
}
