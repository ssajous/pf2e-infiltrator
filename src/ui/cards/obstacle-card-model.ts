// What an obstacle card shows, worked out without Foundry so that it can be tested. The card sheet turns it into
// HTML. What reaches a player's model is what a player may see: no DC, no GM text, no hidden Awareness Points.
import type { ObstacleState } from '../../rules/reducer/state';
import { type RollLink, loreStatistic, rollLink, rollOptionFor } from '../../rules/roll-links';
import type { CheckOption, DifficultyTag } from '../../rules/schema/checks';
import type { Obstacle } from '../../rules/schema/obstacles';
import { rollsSecret } from '../../rules/secret';

type Roll = CheckOption['roll'];

export interface CardViewer {
    isGm: boolean;
    /** The viewing player's character, when they have one. */
    pc?: string;
    /** Whether the viewer's character has the statistic, which decides whether a Lore can be linked. */
    hasStatistic(statistic: string): boolean;
}

export interface ObstacleCardInput {
    runId: string;
    obstacle: Obstacle;
    state: ObstacleState;
    viewer: CardViewer;
    sluggify: (text: string) => string;
    /** The text of each roll link. */
    label: string;
}

export interface CardRow {
    option: string;
    difficulty: DifficultyTag;
    roll: Roll;
    approach: string;
    link: RollLink;
}

/** A line of the GM-only footer. */
export interface CardDc {
    option: string;
    roll: Roll;
    /** Tells apart two options that roll the same thing. */
    approach: string;
    dc: number;
}

export interface ObstacleCard {
    name: string;
    art: string;
    sizeNote: string;
    playerText: string;
    overcome: boolean;
    /** For an individual obstacle, whether the viewing player's own character is done. */
    viewerDone?: boolean;
    /** The ways through still open. */
    rows: CardRow[];
    /** Every option's DC: for the GM only. */
    dcs?: CardDc[];
}

/**
 * pf2e cannot roll a Lore the character lacks (`src/scripts/ui/inline-roll-links.ts` in pf2e 8.7.0), so a player
 * without it gets no link. The GM, who rolls for whoever is selected, always gets one.
 */
function viewerCanRoll(roll: Roll, { viewer, sluggify }: ObstacleCardInput): boolean {
    if (roll.kind !== 'lore' || viewer.isGm) return true;
    return viewer.hasStatistic(loreStatistic(roll.name, sluggify));
}

function cardRow(option: CheckOption, input: ObstacleCardInput): CardRow {
    const { runId, obstacle, state, sluggify, label } = input;
    const { difficulty, dc } = state.options[option.id];
    const link = viewerCanRoll(option.roll, input)
        ? rollLink(option.roll, {
              dc: dc.value,
              secret: rollsSecret(option),
              rollOption: rollOptionFor(runId, obstacle.id, option.id),
              label,
              sluggify,
          })
        : { kind: 'gmResolves' as const };
    return { option: option.id, difficulty, roll: option.roll, approach: option.approach, link };
}

function viewerDone({ obstacle, state, viewer }: ObstacleCardInput): boolean | undefined {
    if (obstacle.scope !== 'individual' || viewer.isGm || viewer.pc === undefined) return undefined;
    return state.pcs[viewer.pc]?.done;
}

export function obstacleCard(input: ObstacleCardInput): ObstacleCard {
    const { obstacle, state, viewer } = input;
    const open = obstacle.options.filter((option) => !state.options[option.id].closed);
    const done = viewerDone(input);
    return {
        name: obstacle.name,
        art: obstacle.art,
        sizeNote: obstacle.sizeNote,
        playerText: obstacle.playerText,
        overcome: state.status === 'overcome',
        ...(done !== undefined && { viewerDone: done }),
        rows: open.map((option) => cardRow(option, input)),
        ...(viewer.isGm && {
            dcs: obstacle.options.map(({ id, roll, approach }) => ({
                option: id,
                roll,
                approach,
                dc: state.options[id].dc.value,
            })),
        }),
    };
}
