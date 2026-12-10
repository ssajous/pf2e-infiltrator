// What a card sheet draws, worked out without Foundry so that it can be tested. It reads only the projections of
// `rules/player-cards.ts` and `rules/player-view.ts`, never the run's state or the design's GM fields.
import type { WayThrough } from '../../rules/player-cards';
import type { StatusStrip } from '../../rules/player-view';
import { type RollLink, loreStatistic } from '../../rules/roll-links';
import type { CheckOption, DifficultyTag } from '../../rules/schema/checks';
import type { EdgePoint } from '../../rules/schema/edge-points';
import type { StripSettings } from '../../foundry/settings';

type Roll = CheckOption['roll'];

export interface CardViewer {
    isGm: boolean;
    /** The characters the viewer plays. */
    pcs: string[];
    /** Whether the viewer's character has the statistic, which decides whether a Lore can be linked. */
    hasStatistic(statistic: string): boolean;
}

/** One row of a Ways Through table, ready to draw: its link, or `gmResolves` when there can be none. */
export interface WayRow {
    difficulty: DifficultyTag;
    roll: Roll;
    approach: string;
    link: RollLink;
}

const GM_RESOLVES: RollLink = { kind: 'gmResolves' };

/**
 * pf2e cannot roll a Lore the character lacks (`src/scripts/ui/inline-roll-links.ts` in pf2e 8.7.0), so a player
 * without it gets no link. The GM, who rolls for whoever is selected, always gets one.
 */
function viewerCanRoll(roll: Roll, viewer: CardViewer, sluggify: (text: string) => string): boolean {
    if (roll.kind !== 'lore' || viewer.isGm) return true;
    return viewer.hasStatistic(loreStatistic(roll.name, sluggify));
}

export function wayRows(
    ways: WayThrough[],
    linkOf: (way: WayThrough) => RollLink | undefined,
    viewer: CardViewer,
    sluggify: (text: string) => string,
): WayRow[] {
    return ways.map((way) => ({
        difficulty: way.difficulty,
        roll: way.roll,
        approach: way.approach,
        link: (viewerCanRoll(way.roll, viewer, sluggify) && linkOf(way)) || GM_RESOLVES,
    }));
}

export interface StripEdgePoint {
    name: string;
    playerText: string;
    restriction?: string;
    holderName?: string;
    /** Only once revealed to this viewer. */
    truth?: { kind: EdgePoint['kind']; gmTruth: string };
}

/** The status strip as the world settings let it show. Undefined when it would show nothing. */
export interface StripView {
    band?: { name: string; playerText: string };
    visibleAp?: number;
    edgePoints: StripEdgePoint[];
    timers: { playerText: string; roundsLeft: number }[];
}

export function stripView(
    strip: StatusStrip,
    settings: StripSettings,
    nameOf: (pc: string) => string | undefined,
): StripView | undefined {
    const edgePoints = settings.edgePoints
        ? strip.edgePoints.map(({ name, playerText, restriction, holder, truth }) => {
              const holderName = holder === undefined ? undefined : nameOf(holder);
              return {
                  name,
                  playerText,
                  ...(restriction !== undefined && { restriction }),
                  ...(holderName !== undefined && { holderName }),
                  ...(truth && { truth }),
              };
          })
        : [];
    const view: StripView = {
        ...(settings.band && strip.band && { band: strip.band }),
        ...(strip.visibleAp !== undefined && { visibleAp: strip.visibleAp }),
        edgePoints,
        timers: strip.timers,
    };
    const empty = !view.band && view.visibleAp === undefined && edgePoints.length === 0 && view.timers.length === 0;
    return empty ? undefined : view;
}
