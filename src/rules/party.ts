export interface PartyMember {
    id: string;
    name: string;
}

/** The PCs running the infiltration. The Foundry layer fills it from pf2e's active party. */
export interface Party {
    members: PartyMember[];
    level: number;
}
