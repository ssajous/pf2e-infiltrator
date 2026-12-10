import type { Party } from '../rules/party';

/** The PCs, or that there are none: no party actor, or one with no character among its members. */
export type PartyReading = { found: true; party: Party } | { found: false };

/** The party a run plays with: the one it started with while it exists, else pf2e's active party. */
export function partyActorFor(partyId: string | null): Pf2ePartyActor | null {
    const recorded = partyId === null ? undefined : game.actors.get(partyId);
    if (recorded?.isOfType('party')) return recorded;
    return game.actors.party;
}

/**
 * pf2e's own party level: the rounded mean of its characters' levels (`src/module/actor/party/data.ts` in pf2e 8.7.0).
 * It is worked out here from the members because pf2e prepares the party 50 ms after a member changes
 * (`src/module/actor/party/document.ts`, `_resetAndRerenderDebounced`), after the member's update hook has fired, so
 * the party's own value would still be the old one when this module re-renders.
 */
function partyLevel(characters: foundry.documents.Actor[]): number {
    return Math.round(characters.reduce((sum, { level }) => sum + level, 0) / characters.length);
}

/** The PCs are the party's character members (spec section 8): pf2e's party can also hold familiars and NPCs. */
export function readParty(actor: Pf2ePartyActor | null): PartyReading {
    const characters = actor?.members.filter((member) => member.isOfType('character')) ?? [];
    if (characters.length === 0) return { found: false };
    return {
        found: true,
        party: { members: characters.map(({ id, name }) => ({ id, name })), level: partyLevel(characters) },
    };
}
