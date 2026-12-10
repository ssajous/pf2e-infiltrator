// The feasibility estimate's inputs (party size and level, Edge Points, start option), their bounds and defaults, and
// the estimate for them: shared by the panel, the design sheet, the GM view and the macro API. Pure.
import { helpfulUnspent } from '../rules/edge-points';
import { type FeasibilityEstimate, estimateFeasibility } from '../rules/feasibility';
import type { Party } from '../rules/party';
import type { RunState } from '../rules/reducer/state';
import type { Design } from '../rules/schema/design';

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

/**
 * A run's inputs: its party, the start option it began with, and the unspent Edge Points it holds that would turn a
 * failure into a success (the estimate is the GM's, so it knows a dud or a cursed one for what it is).
 */
export const runInputs = (party: Party | undefined, state: RunState): FeasibilityInputs =>
    defaultInputs(party, state.startOption ?? '', helpfulUnspent(state.edgePoints).length);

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
