import { isSuccess } from '../core-results';
import type { Degree } from '../schema/common';
import type { Opportunity } from '../schema/opportunities';
import { holds, optionStates } from './options';
import type { Replay } from './replay';
import type { OpportunityState } from './state';

type Unavailable = NonNullable<OpportunityState['unavailable']>;

/** Notes an attempt at an opportunity. With no degree there was no check, which is no success. */
export function noteUse({ ledger }: Replay, { id }: Opportunity, degree: Degree | undefined): void {
    ledger.timesUsed.set(id, (ledger.timesUsed.get(id) ?? 0) + 1);
    if (degree !== undefined && isSuccess(degree)) ledger.succeededOpportunities.add(id);
    ledger.fightSinceLastUse.set(id, false);
}

/** Why an opportunity has run out, by how often the design lets it be attempted. */
const RUN_OUT: Record<Opportunity['availability'], (replay: Replay, id: string) => Unavailable | undefined> = {
    once: ({ ledger }, id) => (ledger.timesUsed.has(id) ? 'used' : undefined),
    repeatable: () => undefined,
    untilSuccess: ({ ledger }, id) => (ledger.succeededOpportunities.has(id) ? 'succeeded' : undefined),
    // It comes once after each fight, so there is none before the first fight.
    oncePerFight: ({ ledger }, id) => (ledger.fightSinceLastUse.get(id) ? undefined : 'noFight'),
};

// An opportunity that has run out says so, whatever its requirement: meeting the requirement would not bring it back.
export function whyOpportunityUnavailable(replay: Replay, opportunity: Opportunity): Unavailable | undefined {
    const runOut = RUN_OUT[opportunity.availability](replay, opportunity.id);
    if (runOut) return runOut;
    const { condition } = opportunity.requirements;
    return condition === undefined || holds(replay, condition) ? undefined : 'requirements';
}

/** Opportunity checks are not obstacle checks, so no DC increase applies to their options. */
const NO_DC_INCREASE = 0;

export function opportunityState(replay: Replay, opportunity: Opportunity): OpportunityState {
    const { ledger } = replay;
    const unavailable = whyOpportunityUnavailable(replay, opportunity);
    return {
        available: unavailable === undefined,
        ...(unavailable !== undefined && { unavailable }),
        timesUsed: ledger.timesUsed.get(opportunity.id) ?? 0,
        succeeded: ledger.succeededOpportunities.has(opportunity.id),
        fightSinceLastUse: ledger.fightSinceLastUse.get(opportunity.id) ?? false,
        options: optionStates(replay, opportunity.options, NO_DC_INCREASE),
    };
}
