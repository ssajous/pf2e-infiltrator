import type { OpportunityState } from '../../../rules/reducer/state';
import type { Opportunity } from '../../../rules/schema/opportunities';
import type { GmViewInput } from './input';
import { type OptionRow, optionRows } from './options';
import { type ShowControl, showControl } from './show';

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
    options: OptionRow[];
    /** It has no check, so attempting it applies its automatic result. */
    automatic: boolean;
    /** Not available now: its result buttons stay live but look subdued. */
    subdued: boolean;
    show: ShowControl;
}

/** Opportunities in the design's order, with whether each can be used now and why not. */
export function opportunitiesModel(input: GmViewInput): OpportunityRow[] {
    const { design, state } = input;
    return design.opportunities.map((opportunity) => {
        const { available, unavailable, timesUsed, options } = state.opportunities[opportunity.id];
        return {
            id: opportunity.id,
            name: opportunity.name,
            gmText: opportunity.gmText,
            availability: opportunity.availability,
            available,
            subdued: !available,
            ...(unavailable && { unavailable }),
            requirementText: opportunity.requirements.text,
            timesUsed,
            options: optionRows(opportunity.options, options),
            automatic: opportunity.options.length === 0,
            show: showControl(input, { kind: 'opportunity', id: opportunity.id }),
        };
    });
}
