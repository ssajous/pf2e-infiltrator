// What players may see. Every player surface reads the design and the state only through the projections in this
// file. Each builds its answer field by field from what it is allowed to show and never copies an object whole, so a
// field added to the design or to the state stays out until someone lets it in here.
//
// One secret travels outside these projections on purpose: a roll link carries its DC in its text, which pf2e keeps
// off the screen for players (`showDC:gm`). `rollLink` builds it; nothing here does.
import { unspent } from './edge-points';
import { ownDifficulty } from './dc';
import type { Party } from './party';
import type { HeldEdgePoint, RunState } from './reducer/state';
import { resultFor, shownDegree } from './results';
import type { CheckOption, DifficultyTag } from './schema/checks';
import type { Degree } from './schema/common';
import type { Design } from './schema/design';
import type { EdgePoint } from './schema/edge-points';
import type { Activity } from './schema/preparation';
import { rollsSecret } from './secret';

/** Who is looking: the PCs this player plays. A viewer with no PC sees only what everyone sees. */
export interface Viewer {
    pcs: string[];
}

interface StatusStripOptions {
    /** The world setting that shows players the visible Awareness Points as a number. Off by default. */
    showVisibleAp: boolean;
}

/** An Edge Point as a player sees it. A poisoned one is told from a good one only by `truth`. */
interface PlayerEdgePoint {
    id: string;
    name: string;
    playerText: string;
    /** The words of its restriction. */
    restriction?: string;
    holder?: string;
    /** What it really is. Present only once the GM has revealed it to this viewer. */
    truth?: { kind: EdgePoint['kind']; gmTruth: string };
}

interface PlayerBand {
    name: string;
    playerText: string;
}

interface PlayerTimer {
    playerText: string;
    roundsLeft: number;
}

export interface StatusStrip {
    /** The band the house is in. Hidden Awareness Points move it too, without the players learning why. */
    band?: PlayerBand;
    /** The visible pool only, and only when the setting asks for it. */
    visibleAp?: number;
    /** The Edge Points the party holds and has not spent. */
    edgePoints: PlayerEdgePoint[];
    /** The running timers the design gave words for the players. */
    timers: PlayerTimer[];
}

function isRevealedTo({ revealedTo = [] }: HeldEdgePoint, viewer: Viewer): boolean {
    return revealedTo === 'everyone' || revealedTo.some((pc) => viewer.pcs.includes(pc));
}

export function playerEdgePoint(held: HeldEdgePoint, viewer: Viewer): PlayerEdgePoint {
    const { name, playerText, restriction, kind, gmTruth } = held.edgePoint;
    return {
        id: held.id,
        name,
        playerText,
        ...(restriction && { restriction: restriction.text }),
        ...(held.holder !== undefined && { holder: held.holder }),
        ...(isRevealedTo(held, viewer) && { truth: { kind, gmTruth } }),
    };
}

/** The band in force, for players: none while the run prepares, since the infiltration has not begun. */
function playerBand(design: Design, state: RunState): PlayerBand | undefined {
    if (state.phase === 'preparation') return undefined;
    const band = design.awareness.bands.find(({ id }) => id === state.awareness.band);
    return band && { name: band.name, playerText: band.playerText };
}

function playerTimers(design: Design, state: RunState): PlayerTimer[] {
    return design.timers.flatMap(({ id, playerText }) => {
        const timer = state.timers[id];
        return timer?.status === 'running' && playerText !== '' ? [{ playerText, roundsLeft: timer.roundsLeft }] : [];
    });
}

/** The strip at the top of a player card: the band, the party's Edge Points and the timers players know of. */
export function statusStrip(design: Design, state: RunState, viewer: Viewer, options: StatusStripOptions): StatusStrip {
    const band = playerBand(design, state);
    return {
        ...(band && { band }),
        ...(options.showVisibleAp && { visibleAp: state.ap.visible }),
        edgePoints: unspent(state.edgePoints).map((held) => playerEdgePoint(held, viewer)),
        timers: playerTimers(design, state),
    };
}

const visibleActivity = (design: Design, id: string): Activity | undefined =>
    design.preparation.activities.find((activity) => activity.id === id && !activity.hidden);

interface ShownPreparationResult {
    activity: string;
    name: string;
    /** The degree the players are shown, which a design can make differ from what was rolled. */
    degree: Degree;
    /** The player text of the degree shown, so that a faked result reads exactly like a real one. */
    playerText: string;
}

/**
 * What the players are told of a preparation result, given the degree really rolled. Nothing of the true degree
 * comes out. A hidden activity shows nothing at all.
 */
export function shownPreparationResult(
    design: Design,
    result: { activity: string; degree: Degree },
): ShownPreparationResult | undefined {
    const activity = visibleActivity(design, result.activity);
    if (!activity) return undefined;
    const degree = shownDegree(activity.results, result.degree);
    return {
        activity: activity.id,
        name: activity.name,
        degree,
        playerText: resultFor(activity.results, degree)?.playerText ?? '',
    };
}

interface PreparationCardOption {
    id: string;
    roll: CheckOption['roll'];
    approach: string;
    /** The tag from the option's own DC. An override that follows the run does not change it. */
    difficulty: DifficultyTag;
    secret: boolean;
}

export interface PreparationCardActivity {
    id: string;
    name: string;
    /** The compendium entry that holds the rules text. */
    uuid?: string;
    traits: string[];
    cost: string;
    /** The words of its requirements. Whether they are met is not shown: that could give a faked result away. */
    requirements: string;
    options: PreparationCardOption[];
}

function cardOptions(activity: Activity, party: Party): PreparationCardOption[] {
    return activity.options.map((option) => ({
        id: option.id,
        roll: option.roll,
        approach: option.approach,
        difficulty: ownDifficulty(option, party),
        secret: rollsSecret(option, activity),
    }));
}

/**
 * The activity list of the Preparation card: every activity that is not hidden, with what is rolled for it. It is
 * given the design and the party and nothing of the run, so it cannot show a result, an attempt, whether an activity
 * is available, or an option that closed or got easier because of how a secret roll really came out.
 */
export function preparationCard(design: Design, party: Party): PreparationCardActivity[] {
    return design.preparation.activities
        .filter(({ hidden }) => !hidden)
        .map((activity) => ({
            id: activity.id,
            name: activity.name,
            ...(activity.uuid !== undefined && { uuid: activity.uuid }),
            traits: [...activity.traits],
            cost: activity.cost,
            requirements: activity.requirements.text,
            options: cardOptions(activity, party),
        }));
}
