// An estimate, not a rule: the planning arithmetic of the pf2e-infiltration skill's dc-guide.md, section 4 ("Sizing
// IP and AP (the feasibility math)"), applied to a design for one party. Whatever the guide does not give, it leaves
// out and lists in `notModelled`.
import { thresholdTrack } from '../awareness';
import { levelDc } from '../dc-table';
import type { Party } from '../party';
import type { Design } from '../schema/design';
import { clockAp } from './clock';
import { type ComplicationEstimate, complicationEstimate } from './complications';
import { type CheckCost, type EstimateContext, startOfRunFacts } from './cost';
import { type Finish, finish } from './finish';
import { type ObjectiveEstimate, objectiveEstimate } from './objectives';
import { type ObstacleEstimate, obstacleEstimate } from './obstacles';
import { type CheckRates, RATES_AT_LEVEL_DC, RATE_SHIFT_PER_TWO_DC } from './rates';

export type { ComplicationEstimate } from './complications';
export type { Finish, ThresholdReading } from './finish';
export type { ObjectiveEstimate } from './objectives';
export type { ObstacleEstimate } from './obstacles';
export type { CheckCost, CostBasis } from './cost';
export type { CheckRates } from './rates';

/** dc-guide.md section 4, "Expected AP at the finish": "- about 1 per Edge Point since each EP erases a failure". */
const AP_PER_EDGE_POINT = 1;

/**
 * dc-guide.md section 4, "Targets": the first complication tier at about half of E[AP], a second at or just below
 * E[AP], and failure at about 1.5x E[AP] for a tense run, 2x for a standard one and 2.5x for a forgiving one.
 */
const THRESHOLD_TARGETS = { first: 0.5, second: 1, failAt: { tense: 1.5, standard: 2, forgiving: 2.5 } } as const;

/** What the estimate does not account for, because the guide gives no arithmetic for it. */
const NOT_MODELLED = [
    /** The guide gives no allowance for turns spent preparing to Aid. */
    'aid',
    /** DCs rising with the Awareness thresholds reached during the run. */
    'awarenessDcIncrease',
    /** AP from authored effects: results, loud options, reasons, timers, preparation. */
    'authoredEffects',
    /** Requirements, closed obstacles and strict order, which can keep the party off its cheapest obstacles. */
    'requirements',
    /** Complications triggered by a critical failure. */
    'criticalFailureTriggers',
    /** The rounds that complication checks take. */
    'complicationRounds',
] as const;

/**
 * The estimate's own simplifications, where the guide gives no arithmetic but the estimate needs a number. Each is
 * named where it is applied, so the panel can tell guide arithmetic from this module's choices.
 */
const OWN_RULES = [
    /** A flat check counts for no DC: no DC table calibrates it (`cost.ts`). */
    'flatChecksLeftOut',
    /** A Lore or a Strike is read only when an element offers no skill, Perception, save or action (`cost.ts`). */
    'loreAndStrikeOnlyWithoutOtherOptions',
    /** An option closed when the run begins is not read (`cost.ts`). */
    'closedOptionsLeftOut',
    /** No DC is read further from the level DC than the widest DC adjustment, nor a rate below 0 (`rates.ts`). */
    'dcOffsetWithinAdjustmentTable',
    /** A check never earns more IP than the obstacle needs: the guide's note on 1 IP obstacles, made general. */
    'noMoreIpThanNeeded',
    /** Where the completion asks for some of the obstacles, it takes those that cost fewest checks (`objectives.ts`). */
    'cheapestObstaclesFirst',
    /** Toward an IP target it takes the obstacles that earn most IP a check first (`objectives.ts`). */
    'fastestIpTowardTarget',
    /** The last obstacle toward an IP target counts only for the IP still needed (`objectives.ts`). */
    'obstaclesCountedInPart',
    /** A clock the design changed counts round by round at the amount in force, a part round in part (`clock.ts`). */
    'changedClockRoundByRound',
    /** A complication counts in full when the expected AP or rounds reach a trigger, else not at all. */
    'complicationsAtReachedTriggers',
    /** A complication takes its IP's checks, or one check, or one a PC, as its rollers say (`complications.ts`). */
    'complicationChecksByRollers',
    /** Edge Points take off no more AP than failed checks are expected to add (`index.ts`). */
    'edgePointsEraseOnlyFailures',
] as const;

export interface FeasibilityOptions {
    /** The start option the run begins with: its starting AP is added and the objectives it skips cost nothing. */
    startOption?: string;
    /** Edge Points the party is expected to bring. Default: none. */
    edgePoints?: number;
}

export interface ExpectedAp {
    fromChecks: number;
    fromClock: number;
    fromStart: number;
    /** The allowance for the complication checks the estimate expects. */
    complications: number;
    total: number;
}

export interface FeasibilityAssumptions {
    /** The party's level-based DC, which every DC offset is measured from. */
    levelDc: number;
    ratesAtLevelDc: CheckRates;
    rateShiftPerTwoDc: number;
    /** The rates used: one entry for each DC offset of an obstacle counted or an expected complication with a check. */
    ratesByDcOffset: ({ dcOffset: number } & CheckRates)[];
    apPerEdgePoint: number;
    thresholdTargets: typeof THRESHOLD_TARGETS;
    notModelled: readonly (typeof NOT_MODELLED)[number][];
    ownRules: readonly (typeof OWN_RULES)[number][];
}

export interface FeasibilityEstimate {
    partySize: number;
    obstacles: ObstacleEstimate[];
    objectives: ObjectiveEstimate[];
    complications: ComplicationEstimate[];
    /** Obstacle checks for every objective the start option does not skip. */
    checks: number;
    /** dc-guide.md section 4: the checks shared out among the PCs, one check each a round. */
    rounds: number;
    ap: ExpectedAp;
    withoutEdgePoints: Finish;
    withEdgePoints: Finish;
    assumptions: FeasibilityAssumptions;
}

const sum = (numbers: number[]): number => numbers.reduce((total, number) => total + number, 0);

function ratesByDcOffset(read: CheckCost[]): FeasibilityAssumptions['ratesByDcOffset'] {
    const byOffset = new Map(read.map(({ dcOffset, rates }) => [dcOffset, { dcOffset, ...rates }]));
    return [...byOffset.values()].sort((first, second) => first.dcOffset - second.dcOffset);
}

/** The obstacles the objectives counted, and the expected complications that take a check. */
function ratesRead(
    obstacles: ObstacleEstimate[],
    objectives: ObjectiveEstimate[],
    complications: ComplicationEstimate[],
): CheckCost[] {
    const counted = new Set(objectives.flatMap((objective) => objective.obstacles));
    return [
        ...obstacles.filter(({ obstacle }) => counted.has(obstacle)),
        ...complications.filter(({ expected, checks }) => expected && checks > 0),
    ];
}

/**
 * The estimate's own rule (`edgePointsEraseOnlyFailures`): an Edge Point erases a failure, so together they never
 * take off more AP than failed checks are expected to add.
 */
const edgePointReduction = (edgePoints: number, ap: ExpectedAp): number =>
    Math.min(edgePoints * AP_PER_EDGE_POINT, ap.fromChecks + ap.complications);

/** How many checks, rounds and AP the design is expected to take for this party, and where that lands it. */
export function estimateFeasibility(
    design: Design,
    party: Party,
    { startOption, edgePoints = 0 }: FeasibilityOptions = {},
): FeasibilityEstimate {
    const start = design.startOptions.find(({ id }) => id === startOption);
    const context: EstimateContext = { party, facts: startOfRunFacts(design, start, edgePoints) };
    const partySize = party.members.length;
    const track = thresholdTrack(design.awareness);

    const obstacles = design.obstacles.map((obstacle) => obstacleEstimate(obstacle, context));
    const byId = new Map(obstacles.map((estimate) => [estimate.obstacle, estimate]));
    const skips = new Set(start?.skipObjectives ?? []);
    const objectives = design.objectives.map((objective) =>
        objectiveEstimate(objective, byId, partySize, skips.has(objective.id)),
    );
    const checks = sum(objectives.map((objective) => objective.checks));
    const rounds = partySize > 0 ? checks / partySize : 0;

    const fromChecks = sum(objectives.map(({ ap }) => ap));
    const fromClock = clockAp(design.clock, rounds);
    const fromStart = start?.ap ?? 0;
    const reach = { ap: fromChecks + fromClock + fromStart, rounds, track };
    const complications = design.complications.map((complication) =>
        complicationEstimate(complication, context, reach),
    );
    const complicationAp = sum(complications.filter(({ expected }) => expected).map(({ ap }) => ap));
    const ap = { fromChecks, fromClock, fromStart, complications: complicationAp, total: reach.ap + complicationAp };

    const { failAt } = design.awareness;
    return {
        partySize,
        obstacles,
        objectives,
        complications,
        checks,
        rounds,
        ap,
        withoutEdgePoints: finish(track, failAt, ap.total, 0),
        withEdgePoints: finish(track, failAt, ap.total - edgePointReduction(edgePoints, ap), edgePoints),
        assumptions: {
            levelDc: levelDc(party.level),
            ratesAtLevelDc: RATES_AT_LEVEL_DC,
            rateShiftPerTwoDc: RATE_SHIFT_PER_TWO_DC,
            ratesByDcOffset: ratesByDcOffset(ratesRead(obstacles, objectives, complications)),
            apPerEdgePoint: AP_PER_EDGE_POINT,
            thresholdTargets: THRESHOLD_TARGETS,
            notModelled: NOT_MODELLED,
            ownRules: OWN_RULES,
        },
    };
}
