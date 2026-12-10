// The GM view is drawn by small builders, one per part, that take this input and need no Foundry, so that each can
// be tested. A later part is one more builder and one more template.
import type { PartyMember } from '../../../rules/party';
import type { RunState } from '../../../rules/reducer/state';
import type { ShownCard } from '../../../foundry/cards';
import type { GmViewLayout } from '../../../foundry/settings';
import type { FocusKey } from './focus';
import type { Design } from '../../../rules/schema/design';
import type { PlayerUser } from './show';

export interface GmViewInput {
    design: Design;
    state: RunState;
    /** The PCs. Empty when there is no party. */
    members: PartyMember[];
    partyFound: boolean;
    /** The cards players can see now, and whom to. */
    shown: ShownCard[];
    /** The players who are not GMs, to show a card to. */
    players: PlayerUser[];
    /** Whom the GM picked to show each card to next, by `subjectKey`: everyone or a user id. */
    showTargets: ReadonlyMap<string, string>;
    /** The PC the GM picked on an individual obstacle or a complication, by its id. */
    pickedPcs: ReadonlyMap<string, string>;
    /** The option the GM named for the next result on an obstacle, by obstacle id. */
    namedOptions: ReadonlyMap<string, string>;
    /** The PCs who have acted this round, as the run stores them. */
    hasActed: readonly string[];
    /** The count of successes the GM picked for a group-scored complication, by its id. */
    groupSuccesses: ReadonlyMap<string, number>;
    /** The complication the GM picked to trigger by hand. */
    triggerChoice?: string;
    /** The idle timer picked to start by hand. */
    timerChoice?: string;
    /** The holder picked for the next grant from each library entry, by entry id. */
    libraryHolders: ReadonlyMap<string, string>;
    /** Where each spent Edge Point's follow-up goes, as `kind:id`, by held Edge Point id. */
    followUpTargets: ReadonlyMap<string, string>;
    /** Spent Edge Points whose follow-up was applied from this window. */
    followedUp: ReadonlySet<string>;
    /** The layout the window draws: the focus list and pane, or Full view. */
    layout: GmViewLayout;
    /** The item the focus pane shows, as the window remembers it. Undefined before the first render. */
    focused?: FocusKey;
    /** The list groups the GM collapsed or expanded, by group id: each flips how its group starts. */
    collapsedToggles: ReadonlySet<string>;
}

/**
 * The PC picked on an element, if it is still a party member. The model and the button handlers both ask this, so a
 * button is enabled exactly when its handler will act.
 */
export function pickedMember(
    members: readonly PartyMember[],
    picks: ReadonlyMap<string, string>,
    element: string,
): string | undefined {
    const pc = picks.get(element);
    return members.some(({ id }) => id === pc) ? pc : undefined;
}

/** The complication the trigger button acts on: the one picked while the design has it, else the first. */
export function chosenTrigger(
    complications: readonly { id: string }[],
    choice: string | undefined,
): string | undefined {
    return complications.some(({ id }) => id === choice) ? choice : complications[0]?.id;
}

/** The option named for the next result on an element, if the element still has it (a re-import can remove it). */
export function namedOptionOf(
    options: readonly { id: string }[],
    named: ReadonlyMap<string, string>,
    element: string,
): string | undefined {
    const option = named.get(element);
    return options.some(({ id }) => id === option) ? option : undefined;
}

/** A PC as a chip: who they are, and whether the chip is picked. */
export interface PcChip {
    id: string;
    name: string;
    picked: boolean;
}
