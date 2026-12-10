import type { OpportunityState } from '../../../rules/reducer/state';
import type { Opportunity } from '../../../rules/schema/opportunities';
import type { GmViewInput } from './input';
import { type OptionRow, optionRows } from './options';
import { type ShowControl, showControl } from './show';
import { nameLookup } from './names';
import {
    type DegreeEffect,
    type ResultLine,
    authoredResults,
    automaticTip,
    degreeEffects,
    resultTips,
    withAutomaticTip,
} from './results';
import type { Degree } from '../../../rules/schema/common';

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
    /** Its authored results, for the GM to read before pressing one, and what each degree button applies. */
    authored: ResultLine[];
    tips: Partial<Record<Degree, ResultLine>>;
    /** What each degree button says it does: an opportunity has no core result, so only the authored effects. */
    degreeEffects: Record<Degree, DegreeEffect>;
    /** The automatic result, for its button's tooltip. */
    automaticTip?: ResultLine;
}

/** An opportunity gives no IP and has no core result (`opportunityResult`, rules). */
const noCoreResult = () => undefined;

/** Opportunities in the design's order, with whether each can be used now and why not. */
export function opportunitiesModel(input: GmViewInput): OpportunityRow[] {
    const { design, state } = input;
    const name = nameLookup(input);
    return design.opportunities.map((opportunity) => {
        const { available, unavailable, timesUsed, options } = state.opportunities[opportunity.id];
        const tips = resultTips(opportunity, name);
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
            authored: authoredResults(opportunity, name),
            tips,
            degreeEffects: degreeEffects(noCoreResult, tips),
            ...withAutomaticTip(automaticTip(opportunity, name)),
        };
    });
}
