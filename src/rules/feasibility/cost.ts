import { bandStart, hasReached, thresholdStart, thresholdTrack } from '../awareness';
import { type ConditionFacts, evaluateCondition } from '../conditions';
import { resolveDc } from '../dc';
import { initialFlags } from '../flags';
import { levelDc } from '../dc-table';
import type { Party } from '../party';
import type { CheckOption } from '../schema/checks';
import type { Design } from '../schema/design';
import { type CheckRates, checkRates } from './rates';

type StartOption = Design['startOptions'][number];

/** What the estimate reads every check against: the party, and the run as it stands when it begins. */
export interface EstimateContext {
    party: Party;
    facts: ConditionFacts;
}

/**
 * The run as it stands when the infiltration begins: the flags as the start option leaves them, its starting AP, and
 * nothing overcome or succeeded yet. It decides which of an option's `dcOverrides` the estimate reads.
 */
export function startOfRunFacts(design: Design, start: StartOption | undefined, edgePoints: number): ConditionFacts {
    const flags = initialFlags(design);
    for (const { flag, value } of start?.setFlags ?? []) flags.set(flag, value);
    const startAp = start?.ap ?? 0;
    const track = thresholdTrack(design.awareness);
    const reached = (from: number | undefined) => from !== undefined && hasReached({ highestTotalAp: startAp }, from);
    const nothing = () => false;
    return {
        flagValue: (flag) => flags.get(flag) ?? false,
        obstacleOvercome: nothing,
        objectiveComplete: nothing,
        successOnObstacle: nothing,
        successOnOption: nothing,
        totalAp: startAp,
        bandReached: (band) => reached(bandStart(track, band)),
        thresholdReached: (threshold) => reached(thresholdStart(track, threshold)),
        activitySucceeded: nothing,
        round: 1,
        unspentEdgePoints: edgePoints,
    };
}

/**
 * What the DC was read from: the best-fit option, a Lore or Strike for want of anything else, or the level-based DC
 * when no option counts.
 */
export type CostBasis = 'bestFit' | 'loreOrStrike' | 'levelDc';

/** The DC the estimate reads an element at, how far that is from the level-based DC, and the rates there. */
export interface CheckCost {
    dc: number;
    dcOffset: number;
    rates: CheckRates;
    basis: CostBasis;
}

type RollKind = CheckOption['roll']['kind'];

// dc-guide.md section 4 reads a check at the best-fit skill. Of a Lore the guide says only that a relevant one is
// usually the cheapest option, 2 below the main skills (section 2, point 3), and it lists a Strike as a way in
// without giving its Armor Class a place on the DC ladder (section 2, point 4). What follows is the estimate's own
// reasoning and its own rules (`loreAndStrikeOnlyWithoutOtherOptions`, `flatChecksLeftOut`): a Lore is a skill few
// PCs have, and an Armor Class is not set by the ladder, so it reads them only when the element offers nothing
// else, and never a flat check, which no DC table calibrates.
const BEST_FIT_KINDS: ReadonlySet<RollKind> = new Set(['skill', 'perception', 'save', 'action']);
const FALLBACK_KINDS: ReadonlySet<RollKind> = new Set(['lore', 'strike']);

/** The estimate's own rule (`closedOptionsLeftOut`): an option closed when the run begins is one nobody can pick. */
const isOpen = (option: CheckOption, facts: ConditionFacts): boolean =>
    option.closedWhen === undefined || !evaluateCondition(option.closedWhen, facts);

function lowestDc(options: CheckOption[], kinds: ReadonlySet<RollKind>, { party, facts }: EstimateContext) {
    const dcs = options
        .filter((option) => kinds.has(option.roll.kind) && isOpen(option, facts))
        .map((option) => resolveDc(option, party, { facts, dcIncrease: 0 }).value);
    return dcs.length > 0 ? Math.min(...dcs) : undefined;
}

function readDc(options: CheckOption[], context: EstimateContext): { dc: number; basis: CostBasis } {
    const bestFit = lowestDc(options, BEST_FIT_KINDS, context);
    if (bestFit !== undefined) return { dc: bestFit, basis: 'bestFit' };
    const fallback = lowestDc(options, FALLBACK_KINDS, context);
    if (fallback !== undefined) return { dc: fallback, basis: 'loreOrStrike' };
    return { dc: levelDc(context.party.level), basis: 'levelDc' };
}

/**
 * dc-guide.md section 4: "use the DC the party will most often pick (usually the best-fit skill, since players choose
 * their strongest option)". That is the lowest DC among the open skill, Perception, save and action options, before
 * any Awareness DC increase.
 */
export function checkCost(options: CheckOption[], context: EstimateContext): CheckCost {
    const { dc, basis } = readDc(options, context);
    const dcOffset = dc - levelDc(context.party.level);
    return { dc, dcOffset, rates: checkRates(dcOffset), basis };
}

/**
 * The estimate's own rule (`noMoreIpThanNeeded`), from the guide's note on 1 IP obstacles: "a critical success can't
 * earn more than the obstacle needs". One check never earns an earner more IP than the obstacle or complication needs
 * of them, however easy the DC.
 */
export function withinNeed(cost: CheckCost, need: number): CheckCost {
    if (need <= 0 || cost.rates.ip <= need) return cost;
    return { ...cost, rates: { ...cost.rates, ip: need } };
}
