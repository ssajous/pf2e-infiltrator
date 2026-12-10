import type { OpportunityState } from '../../../rules/reducer/state';
import type { Opportunity } from '../../../rules/schema/opportunities';
import type { GmViewInput } from './input';
import { type OptionRow, optionRows } from './options';

export interface OpportunityRow {
    id: string;
    name: string;
    gmText: string;
    availability: Opportunity['availability'];
    /** A hint: a result applies whether or not the opportunity is available. */
    available: boolean;
    unavailable?: OpportunityState['unavailable'];
    requirementText: string;
    timesUsed: number;
    succeeded: boolean;
    options: OptionRow[];
    /** It has no check, so attempting it applies its automatic result. */
    automatic: boolean;
}

/** Opportunities in the design's order, with whether each can be used now and why not. */
export function opportunitiesModel({ design, state }: GmViewInput): OpportunityRow[] {
    return design.opportunities.map((opportunity) => {
        const { available, unavailable, timesUsed, succeeded, options } = state.opportunities[opportunity.id];
        return {
            id: opportunity.id,
            name: opportunity.name,
            gmText: opportunity.gmText,
            availability: opportunity.availability,
            available,
            ...(unavailable && { unavailable }),
            requirementText: opportunity.requirements.text,
            timesUsed,
            succeeded,
            options: optionRows(opportunity.options, options),
            automatic: opportunity.options.length === 0,
        };
    });
}
