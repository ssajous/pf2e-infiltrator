import { thresholdTrack } from '../awareness';
import type { ConditionFacts } from '../conditions';
import { resolveDc } from '../dc';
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
    const flags = new Map(design.flags.map(({ id, initial }) => [id, initial]));
    for (const { flag, value } of start?.setFlags ?? []) flags.set(flag, value);
    const startAp = start?.ap ?? 0;
    const track = thresholdTrack(design.awareness);
    const reached = (from: number | undefined) => from !== undefined && from <= startAp;
    const nothing = () => false;
    return {
        flagValue: (flag) => flags.get(flag) ?? false,
        obstacleOvercome: nothing,
        objectiveComplete: nothing,
        successOnObstacle: nothing,
        successOnOption: nothing,
        totalAp: startAp,
        bandReached: (band) => reached(track.find((step) => step.band === band)?.from),
        thresholdReached: (threshold) => reached(track.find(({ id }) => id === threshold)?.from),
        activitySucceeded: nothing,
        round: 1,
        unspentEdgePoints: edgePoints,
    };
}

/** The DC the estimate reads an element at, how far that is from the level-based DC, and the rates there. */
export interface CheckCost {
    dc: number;
    dcOffset: number;
    rates: CheckRates;
}

// A flat check is not on the ladder of DCs the guide's rates are calibrated on, so it never counts as the best fit. A
// Strike against an Armor Class is: published infiltrations set it on the same ladder (dc-guide.md section 2, point 4).
const OFF_THE_LADDER: ReadonlySet<CheckOption['roll']['kind']> = new Set(['flat']);

/**
 * dc-guide.md section 4: "use the DC the party will most often pick (usually the best-fit skill, since players choose
 * their strongest option)". That is the lowest DC among the options, before any Awareness DC increase. With no
 * option on the ladder, the estimate reads the level-based DC.
 */
export function checkCost(options: CheckOption[], { party, facts }: EstimateContext): CheckCost {
    const partyLevelDc = levelDc(party.level);
    const dcs = options
        .filter(({ roll }) => !OFF_THE_LADDER.has(roll.kind))
        .map((option) => resolveDc(option, party, { facts, dcIncrease: 0 }).value);
    const dc = dcs.length > 0 ? Math.min(...dcs) : partyLevelDc;
    const dcOffset = dc - partyLevelDc;
    return { dc, dcOffset, rates: checkRates(dcOffset) };
}
