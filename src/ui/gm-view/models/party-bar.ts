import type { GmViewInput } from './input';
import { hasActedModel } from './party';
import { shownCardsModel } from './show';

/** The party bar: a chip per PC with their status, who is still to act, and how many cards players can see. */
export function partyBarModel(input: GmViewInput) {
    const members = hasActedModel(input);
    return {
        members,
        toAct: members.filter(({ status }) => status === 'toAct').length,
        shownCount: shownCardsModel(input).length,
        noParty: !input.partyFound,
    };
}
