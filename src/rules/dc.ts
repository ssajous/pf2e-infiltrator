import { type ConditionFacts, evaluateCondition } from './conditions';
import { DC_ADJUSTMENTS, levelDc } from './dc-table';
import { byKind } from './kinds';
import type { Party } from './party';
import type { CheckOption, Dc, DifficultyTag } from './schema/checks';

export interface DcContext {
    /** Answers the conditions of the option's `dcOverrides`. */
    facts: ConditionFacts;
    /** The DC increase in force for this check: the current threshold's, or 0 where the design does not apply it. */
    dcIncrease: number;
}

export interface ResolvedDc {
    /** The option's own DC with its overrides, before the DC increase in force. */
    beforeIncrease: number;
    /** What the check is rolled against. */
    value: number;
}

/** What a DC is for this party, before any override or DC increase. */
export const dcForParty = byKind<Dc, [party: Party], number>({
    fixed: ({ value }) => value,
    level: ({ adjustment }, party) => levelDc(party.level) + DC_ADJUSTMENTS[adjustment],
});

function dcBeforeIncrease(
    option: Pick<CheckOption, 'dc' | 'dcOverrides'>,
    party: Party,
    facts: ConditionFacts,
): number {
    const override = option.dcOverrides.find(({ when }) => evaluateCondition(when, facts));
    return dcForParty(override?.dc ?? option.dc, party);
}

// The DC increase makes the checks of the infiltration harder as the house wakes up. A Strike is rolled against a
// creature's Armor Class, which is that creature's own and not a DC of the infiltration, so it never takes it.
const takesDcIncrease = ({ roll }: Pick<CheckOption, 'roll'>): boolean => roll.kind !== 'strike';

/**
 * The option's DC for this party right now: its own DC, the first override that holds, then the DC increase in
 * force, which the Armor Class of a Strike leaves out.
 */
export function resolveDc(
    option: Pick<CheckOption, 'roll' | 'dc' | 'dcOverrides'>,
    party: Party,
    context: DcContext,
): ResolvedDc {
    const beforeIncrease = dcBeforeIncrease(option, party, context.facts);
    return { beforeIncrease, value: beforeIncrease + (takesDcIncrease(option) ? context.dcIncrease : 0) };
}

function difficultyAgainstPartyLevel(dc: number, party: Party): DifficultyTag {
    const partyLevelDc = levelDc(party.level);
    if (dc < partyLevelDc) return 'easier';
    if (dc > partyLevelDc) return 'harder';
    return 'none';
}

/**
 * The difficulty tag of an option from its own DC alone, with no override and so with nothing of the run in it. It
 * is for a surface that must not follow the run, which a tag that changed with a secret result would do.
 */
export function ownDifficulty(option: Pick<CheckOption, 'dc' | 'difficulty'>, party: Party): DifficultyTag {
    if (option.difficulty !== 'auto') return option.difficulty;
    return difficultyAgainstPartyLevel(dcForParty(option.dc, party), party);
}

/**
 * The difficulty tag players see beside an option. On `auto` it compares the DC with the party's level-based DC,
 * leaving out the DC increase in force, which raises every option alike.
 */
export function resolveDifficulty(
    option: Pick<CheckOption, 'dc' | 'dcOverrides' | 'difficulty'>,
    party: Party,
    facts: ConditionFacts,
): DifficultyTag {
    if (option.difficulty !== 'auto') return option.difficulty;
    return difficultyAgainstPartyLevel(dcBeforeIncrease(option, party, facts), party);
}
