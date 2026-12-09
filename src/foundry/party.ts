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
 * The PCs are the party's character members (spec section 8): pf2e's party can also hold familiars and NPCs. The
 * level is pf2e's own party level, the rounded mean of its characters' levels (`src/module/actor/party/data.ts`).
 */
export function readParty(actor: Pf2ePartyActor | null): PartyReading {
    const characters = actor?.members.filter((member) => member.isOfType('character')) ?? [];
    if (!actor || characters.length === 0) return { found: false };
    return { found: true, party: { members: characters.map(({ id, name }) => ({ id, name })), level: actor.level } };
}
