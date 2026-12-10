import { NO_PARTY, type Party, type PartyMember, partyOfCharacters } from '../rules/party';

/** The PCs, or that there are none: no party actor, or one with no character among its members. */
export type PartyReading = { found: true; party: Party } | { found: false };

/** The party read, or undefined when there is none. */
export const foundParty = (reading: PartyReading): Party | undefined => (reading.found ? reading.party : undefined);

/** The party the rules replay with: the one read, or the empty party when there is none. */
export const partyOrNone = (reading: PartyReading): Party => foundParty(reading) ?? NO_PARTY;

/** The PCs read: the party's members, or none. */
export const membersOfParty = (reading: PartyReading): PartyMember[] => foundParty(reading)?.members ?? [];

/** The party a run plays with: the one it started with while it exists, else pf2e's active party. */
export function partyActorFor(partyId: string | null): Pf2ePartyActor | null {
    const recorded = partyId === null ? undefined : game.actors.get(partyId);
    if (recorded?.isOfType('party')) return recorded;
    return game.actors.party;
}

/** The PCs are the party's character members (spec section 8): pf2e's party can also hold familiars and NPCs. */
export function readParty(actor: Pf2ePartyActor | null): PartyReading {
    const characters = actor?.members.filter((member) => member.isOfType('character')) ?? [];
    const party = partyOfCharacters(characters.map(({ id, name, level }) => ({ id, name, level })));
    return party ? { found: true, party } : { found: false };
}
