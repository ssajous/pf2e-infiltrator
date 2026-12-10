// The GM view is drawn by small builders, one per part, that take this input and need no Foundry, so that each can
// be tested. A later part is one more builder and one more template.
import type { PartyMember } from '../../../rules/party';
import type { RunState } from '../../../rules/reducer/state';
import type { CardSubject } from '../../../rules/schema/card';
import type { Design } from '../../../rules/schema/design';

export interface GmViewInput {
    design: Design;
    state: RunState;
    /** The PCs. Empty when there is no party. */
    members: PartyMember[];
    partyFound: boolean;
    /** The cards players can see now. */
    shown: CardSubject[];
    /** The PC the GM picked on an individual obstacle or a complication, by its id. */
    pickedPcs: ReadonlyMap<string, string>;
    /** The option the GM named for the next result on an obstacle, by obstacle id. */
    namedOptions: ReadonlyMap<string, string>;
    /** The PCs who have acted this round, as the run stores them. */
    hasActed: readonly string[];
}

/** A PC as a chip: who they are, and whether the chip is picked. */
export interface PcChip {
    id: string;
    name: string;
    picked: boolean;
}
