export interface PartyMember {
    id: string;
    name: string;
}

/** The PCs running the infiltration. The Foundry layer fills it from pf2e's active party. */
export interface Party {
    members: PartyMember[];
    level: number;
}

/** A PC as the party reader sees one: who they are and their level. */
export interface Character extends PartyMember {
    level: number;
}

/**
 * The party made of these characters. Its level is pf2e's own party level, the rounded mean of the characters'
 * levels (pf2e 8.7.0, `src/module/actor/party/data.ts`), worked out here from the members because pf2e prepares the
 * party 50 ms after a member changes, after the member's update hook has fired (`src/module/actor/party/document.ts`,
 * `_resetAndRerenderDebounced`), so the party's own value would still be the old one when the module re-renders.
 * Undefined for no characters.
 */
export function partyOfCharacters(characters: Character[]): Party | undefined {
    if (characters.length === 0) return undefined;
    const level = Math.round(characters.reduce((sum, character) => sum + character.level, 0) / characters.length);
    return { members: characters.map(({ id, name }) => ({ id, name })), level };
}

/**
 * What a run plays with when there is no party: no PCs to track, and level-based DCs for a level 1 party, the level
 * a new party starts at. The GM view warns that there is no party.
 */
export const NO_PARTY: Party = { members: [], level: 1 };
