// The feasibility panel's view model: what the panel shows for a design, a party size and level, a start option and
// a number of Edge Points. Every number and every list comes from the rules' estimate (`estimateFeasibility`); this
// file only rounds, names and orders them, so the panel states no rule of its own.
import { type FeasibilityEstimate, type Finish, estimateFeasibility } from '../../rules/feasibility';
import type { Party } from '../../rules/party';
import type { RunState } from '../../rules/reducer/state';
import type { Design } from '../../rules/schema/design';

/** What the GM or the author can change on the panel. */
export interface FeasibilityInputs {
    partySize: number;
    level: number;
    edgePoints: number;
    /** A start option's id, or '' for none. */
    startOption: string;
}

/** The size the panel previews when no party is found: the size the planning guide's examples use. */
export const DEFAULT_PARTY_SIZE = 4;
/** The level the panel previews when no party is found; the author sets the real one on the panel. */
export const DEFAULT_LEVEL = 1;
/** The bounds of the panel's controls: a party of one to eight, levels the DC table covers, a few Edge Points. */
export const INPUT_BOUNDS = {
    partySize: { min: 1, max: 8 },
    level: { min: 0, max: 25 },
    edgePoints: { min: 0, max: 10 },
} as const;

/**
 * The inputs a panel opens with: the party's own size and level when there is a party, and the start option and Edge
 * Points the caller knows of (a run's, in the GM view).
 */
export function defaultInputs(party: Party | undefined, startOption = '', edgePoints = 0): FeasibilityInputs {
    return {
        partySize: party && party.members.length > 0 ? party.members.length : DEFAULT_PARTY_SIZE,
        level: party?.level ?? DEFAULT_LEVEL,
        edgePoints,
        startOption,
    };
}

/** A run's inputs: its party, the start option it began with, and the Edge Points it holds unspent. */
export const runInputs = (party: Party | undefined, state: RunState): FeasibilityInputs =>
    defaultInputs(party, state.startOption ?? '', state.edgePoints.filter(({ spent }) => !spent).length);

/** An input clamped to its control's bounds and made a whole number, so a typed value never breaks the estimate. */
export function boundedInput(key: keyof typeof INPUT_BOUNDS, value: number): number {
    const { min, max } = INPUT_BOUNDS[key];
    return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.trunc(value))) : min;
}

/** A party of the size and level the panel previews. Only the size and level count in an estimate. */
export function previewParty({ partySize, level }: Pick<FeasibilityInputs, 'partySize' | 'level'>): Party {
    return {
        level,
        members: Array.from({ length: partySize }, (_, index) => ({ id: `pc${index + 1}`, name: '' })),
    };
}

/** The estimate the panel shows for these inputs: the same call the API's `estimateFeasibility` makes. */
export const estimateFor = (design: Design, inputs: FeasibilityInputs): FeasibilityEstimate =>
    estimateFeasibility(design, previewParty(inputs), {
        ...(inputs.startOption !== '' && { startOption: inputs.startOption }),
        edgePoints: inputs.edgePoints,
    });

const oneDecimal = (value: number): number => Math.round(value * 10) / 10;
const twoDecimals = (value: number): number => Math.round(value * 100) / 100;

export interface FinishRow {
    band: string;
    from: number;
    /** The threshold's AP over the expected AP, or null when no AP is expected. */
    ratio: number | null;
}

export interface FinishModel {
    edgePoints: number;
    expectedAp: number;
    /** The band the run is expected to finish in, or null while the expected AP is below the first threshold. */
    band: string | null;
    thresholds: FinishRow[];
    failAt: { ap: number; ratio: number | null };
    reachesFailAt: boolean;
}

export interface FeasibilityPanel {
    inputs: FeasibilityInputs;
    bounds: typeof INPUT_BOUNDS;
    /** The design's start options, with the one chosen marked; none is always offered. */
    startOptions: { id: string; label: string; selected: boolean }[];
    /** The party was not found, so the size and level are the panel's defaults until changed. */
    noParty: boolean;
    checks: number;
    rounds: number;
    objectives: { name: string; checks: number; skipped: boolean; reachable: boolean; obstacles: string }[];
    /** Expected AP by source, in the estimate's order, and the total. */
    ap: { source: keyof FeasibilityEstimate['ap']; value: number }[];
    complications: { name: string; checks: number; ap: number }[];
    finishes: FinishModel[];
    guide: {
        levelDc: number;
        ratesAtLevelDc: { ip: number; ap: number };
        rateShiftPerTwoDc: number;
        apPerEdgePoint: number;
        ratesByDcOffset: { dcOffset: number; ip: number; ap: number }[];
        thresholdTargets: { first: number; second: number; tense: number; standard: number; forgiving: number };
    };
    ownRules: string[];
    notModelled: string[];
    /** The estimate as the rules gave it, unrounded: what the API returns for the same inputs. */
    estimate: FeasibilityEstimate;
}

const AP_SOURCES = ['fromChecks', 'fromClock', 'fromStart', 'complications', 'total'] as const;

function finishModel(design: Design, finish: Finish): FinishModel {
    const bandName = (id: string) => design.awareness.bands.find((band) => band.id === id)?.name ?? id;
    const ratio = (value: number | null) => (value === null ? null : twoDecimals(value));
    return {
        edgePoints: finish.edgePoints,
        expectedAp: oneDecimal(finish.expectedAp),
        band: finish.band === null ? null : bandName(finish.band),
        thresholds: finish.thresholds.map(({ band, from, ratio: value }) => ({
            band: bandName(band),
            from,
            ratio: ratio(value),
        })),
        failAt: { ap: finish.failAt.ap, ratio: ratio(finish.failAt.ratio) },
        reachesFailAt: finish.reachesFailAt,
    };
}

/** The panel for a design and the inputs. `partyFound` says whether the defaults came from a real party. */
export function feasibilityPanelModel(
    design: Design,
    inputs: FeasibilityInputs,
    partyFound: boolean,
): FeasibilityPanel {
    const estimate = estimateFor(design, inputs);
    const nameOf = (list: { id: string; name: string }[]) => (id: string) =>
        list.find((element) => element.id === id)?.name ?? id;
    const objectiveName = nameOf(design.objectives);
    const obstacleName = nameOf(design.obstacles);
    const complicationName = nameOf(design.complications);
    const { assumptions } = estimate;
    // With no Edge Points the two finishes are one: the panel shows it once.
    const finishes =
        inputs.edgePoints > 0 ? [estimate.withoutEdgePoints, estimate.withEdgePoints] : [estimate.withoutEdgePoints];
    return {
        inputs,
        bounds: INPUT_BOUNDS,
        startOptions: [
            { id: '', label: '', selected: inputs.startOption === '' },
            ...design.startOptions.map(({ id, label }) => ({ id, label, selected: id === inputs.startOption })),
        ],
        noParty: !partyFound,
        checks: oneDecimal(estimate.checks),
        rounds: oneDecimal(estimate.rounds),
        objectives: estimate.objectives.map(({ objective, checks, skipped, reachable, obstacles }) => ({
            name: objectiveName(objective),
            checks: oneDecimal(checks),
            skipped,
            reachable,
            obstacles: obstacles.map(obstacleName).join(', '),
        })),
        ap: AP_SOURCES.map((source) => ({ source, value: oneDecimal(estimate.ap[source]) })),
        complications: estimate.complications
            .filter(({ expected }) => expected)
            .map(({ complication, checks, ap }) => ({
                name: complicationName(complication),
                checks: oneDecimal(checks),
                ap: oneDecimal(ap),
            })),
        finishes: finishes.map((finish) => finishModel(design, finish)),
        guide: {
            levelDc: assumptions.levelDc,
            ratesAtLevelDc: assumptions.ratesAtLevelDc,
            rateShiftPerTwoDc: assumptions.rateShiftPerTwoDc,
            apPerEdgePoint: assumptions.apPerEdgePoint,
            ratesByDcOffset: assumptions.ratesByDcOffset.map(({ dcOffset, ip, ap }) => ({
                dcOffset,
                ip: twoDecimals(ip),
                ap: twoDecimals(ap),
            })),
            thresholdTargets: {
                first: assumptions.thresholdTargets.first,
                second: assumptions.thresholdTargets.second,
                ...assumptions.thresholdTargets.failAt,
            },
        },
        ownRules: [...assumptions.ownRules],
        notModelled: [...assumptions.notModelled],
        estimate,
    };
}
