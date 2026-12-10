// What a player card may show, kind by kind (spec section 9). Like the projections in `player-view.ts`, each card is
// built field by field from what players may see, so a field added to the design or to the state stays out until
// someone lets it in here. No card carries a DC: the roll link carries it in its text (`wayLink`), which pf2e keeps
// off the screen for players, and the GM-only footer has its own function (`cardDcs`).
import type { Party } from './party';
import { type PreparationCardActivity, preparationCard } from './player-view';
import type { OptionState, RunState } from './reducer/state';
import { type RollLink, rollLink, rollOptionFor } from './roll-links';
import type { CardSubject } from './schema/card';
import type { CheckOption, DifficultyTag } from './schema/checks';
import type { Complication } from './schema/complications';
import type { Design } from './schema/design';
import type { Objective } from './schema/objectives';
import type { Obstacle } from './schema/obstacles';
import type { Activity } from './schema/preparation';
import { rollsSecret } from './secret';
import type { Viewer } from './player-view';

type Roll = CheckOption['roll'];

/** One row of a Ways Through table: what is rolled and how hard it is, never the DC. */
export interface WayThrough {
    /** The element whose option it is, which the roll link names. */
    element: string;
    option: string;
    roll: Roll;
    approach: string;
    difficulty: DifficultyTag;
    secret: boolean;
}

/** The objective an obstacle belongs to, as a heading. Absent when the objective is hidden. */
export interface PlayerHeading {
    name: string;
    playerText: string;
}

/** An obstacle as a card or as one route of an objective card. */
export interface PlayerRoute {
    element: string;
    name: string;
    art: string;
    sizeNote: string;
    playerText: string;
    overcome: boolean;
    /** For an individual obstacle: whether every character of the viewing player is done. Absent otherwise. */
    viewerDone?: boolean;
    /** The ways still open. */
    ways: WayThrough[];
}

export interface PlayerObstacleCard extends PlayerRoute {
    kind: 'obstacle';
    heading?: PlayerHeading;
}

export interface PlayerComplicationCard {
    kind: 'complication';
    element: string;
    name: string;
    art: string;
    playerText: string;
    /** Who rolls: one PC, every PC, or every PC scored as a group. */
    rollers: Complication['rollers']['kind'];
    /** It was dealt with and waits no longer. */
    resolved: boolean;
    ways: WayThrough[];
}

export interface PlayerOpportunityCard {
    kind: 'opportunity';
    element: string;
    name: string;
    art: string;
    playerText: string;
    /** It was used up, or it succeeded where it repeats until it does. */
    done: boolean;
    ways: WayThrough[];
}

export interface PlayerObjectiveCard {
    kind: 'objective';
    element: string;
    heading?: PlayerHeading;
    complete: boolean;
    /** Whether every character of the viewing player is done with the objective. Absent for a viewer with none. */
    viewerDone?: boolean;
    routes: PlayerRoute[];
}

export interface PlayerPreparationCard {
    kind: 'preparation';
    activities: PreparationCardActivity[];
}

export interface PlayerHowItWorksCard {
    kind: 'howItWorks';
    /** The design's own words, empty when it has none (the module then shows its own). */
    text: string;
}

export type PlayerCard =
    | PlayerObstacleCard
    | PlayerComplicationCard
    | PlayerOpportunityCard
    | PlayerObjectiveCard
    | PlayerPreparationCard
    | PlayerHowItWorksCard;

function waysThrough(
    element: string,
    options: CheckOption[],
    states: Record<string, OptionState>,
    activity?: Activity,
): WayThrough[] {
    return options
        .filter(({ id }) => !states[id].closed)
        .map((option) => ({
            element,
            option: option.id,
            roll: option.roll,
            approach: option.approach,
            difficulty: states[option.id].difficulty,
            secret: rollsSecret(option, activity),
        }));
}

/**
 * Done for this viewer: every character they play in the party is done. `done` lists the party's members only, so a
 * viewer whose characters are not in the party is told nothing.
 */
function doneFor(viewer: Viewer, done: Record<string, boolean | undefined>): boolean | undefined {
    const members = viewer.pcs.filter((pc) => Object.hasOwn(done, pc));
    return members.length === 0 ? undefined : members.every((pc) => done[pc] === true);
}

function route(state: RunState, obstacle: Obstacle, viewer: Viewer): PlayerRoute {
    const own = state.obstacles[obstacle.id];
    const done =
        obstacle.scope === 'individual'
            ? doneFor(viewer, Object.fromEntries(Object.entries(own.pcs).map(([pc, { done: is }]) => [pc, is])))
            : undefined;
    return {
        element: obstacle.id,
        name: obstacle.name,
        art: obstacle.art,
        sizeNote: obstacle.sizeNote,
        playerText: obstacle.playerText,
        overcome: own.status === 'overcome',
        ...(done !== undefined && { viewerDone: done }),
        ways: waysThrough(obstacle.id, obstacle.options, own.options),
    };
}

function heading(state: RunState, objective: Objective | undefined): PlayerHeading | undefined {
    if (!objective || state.objectives[objective.id].hidden) return undefined;
    return { name: objective.name, playerText: objective.playerText };
}

function obstacleCard(design: Design, state: RunState, id: string, viewer: Viewer): PlayerObstacleCard | undefined {
    const obstacle = design.obstacles.find((candidate) => candidate.id === id);
    if (!obstacle) return undefined;
    const objective = design.objectives.find(({ obstacles }) => obstacles.includes(id));
    const head = heading(state, objective);
    return { kind: 'obstacle', ...route(state, obstacle, viewer), ...(head && { heading: head }) };
}

function complicationCard(design: Design, state: RunState, id: string): PlayerComplicationCard | undefined {
    const complication = design.complications.find((candidate) => candidate.id === id);
    if (!complication) return undefined;
    const own = state.complications[id];
    return {
        kind: 'complication',
        element: id,
        name: complication.name,
        art: complication.art,
        playerText: complication.playerText,
        rollers: complication.rollers.kind,
        resolved: !own.active && own.timesResolved > 0,
        ways: waysThrough(id, complication.options, own.options),
    };
}

function opportunityCard(design: Design, state: RunState, id: string): PlayerOpportunityCard | undefined {
    const opportunity = design.opportunities.find((candidate) => candidate.id === id);
    if (!opportunity) return undefined;
    const own = state.opportunities[id];
    return {
        kind: 'opportunity',
        element: id,
        name: opportunity.name,
        art: opportunity.art,
        playerText: opportunity.playerText,
        done: own.unavailable === 'used' || own.unavailable === 'succeeded',
        ways: waysThrough(id, opportunity.options, own.options),
    };
}

function objectiveCard(design: Design, state: RunState, id: string, viewer: Viewer): PlayerObjectiveCard | undefined {
    // Only an objective each PC completes on their own has a card (spec section 9).
    const objective = design.objectives.find((candidate) => candidate.id === id);
    if (objective?.completion.kind !== 'eachPcAnyOne') return undefined;
    const own = state.objectives[id];
    const head = heading(state, objective);
    const done = doneFor(viewer, own.pcs);
    return {
        kind: 'objective',
        element: id,
        ...(head && { heading: head }),
        complete: own.complete,
        ...(done !== undefined && { viewerDone: done }),
        routes: objective.obstacles.flatMap((obstacleId) => {
            const obstacle = design.obstacles.find((candidate) => candidate.id === obstacleId);
            return obstacle ? [route(state, obstacle, viewer)] : [];
        }),
    };
}

/**
 * The card a player sees, or undefined when the design has no such element. The Preparation card is given the party
 * and nothing of the run (see `preparationCard`).
 */
export function playerCard(
    design: Design,
    state: RunState,
    party: Party,
    subject: CardSubject,
    viewer: Viewer,
): PlayerCard | undefined {
    switch (subject.kind) {
        case 'obstacle':
            return obstacleCard(design, state, subject.id, viewer);
        case 'complication':
            return complicationCard(design, state, subject.id);
        case 'opportunity':
            return opportunityCard(design, state, subject.id);
        case 'objective':
            return objectiveCard(design, state, subject.id, viewer);
        case 'preparation':
            return { kind: 'preparation', activities: preparationCard(design, party) };
        case 'howItWorks':
            return { kind: 'howItWorks', text: design.howItWorks };
    }
}

/**
 * The name players read for a card, in the journal's page list: the element's name as the design gives it now, or
 * undefined when the card has no name of its own they may see (a hidden objective, the two cards of the run), so that
 * the Foundry layer names it by its kind. Undefined too when the design no longer has the element.
 */
export function cardTitle(design: Design, state: RunState, subject: CardSubject): string | undefined {
    const named = (list: { id: string; name: string }[]) => list.find(({ id }) => id === subject.id)?.name;
    switch (subject.kind) {
        case 'obstacle':
            return named(design.obstacles);
        case 'complication':
            return named(design.complications);
        case 'opportunity':
            return named(design.opportunities);
        case 'objective': {
            const objective = design.objectives.find(({ id }) => id === subject.id);
            const hasCard = objective?.completion.kind === 'eachPcAnyOne';
            return hasCard && !state.objectives[objective.id].hidden ? objective.name : undefined;
        }
        case 'preparation':
        case 'howItWorks':
            return undefined;
    }
}

/** A checked element's option, with its state in the run and the activity it belongs to, if any. */
interface FoundOption {
    option: CheckOption;
    state: OptionState;
    activity?: Activity;
}

function findOption(design: Design, state: RunState, element: string, optionId: string): FoundOption | undefined {
    const pick = (options: CheckOption[], states: Record<string, OptionState> | undefined, activity?: Activity) => {
        const option = options.find(({ id }) => id === optionId);
        const own = states?.[optionId];
        return option && own ? { option, state: own, ...(activity && { activity }) } : undefined;
    };
    const obstacle = design.obstacles.find(({ id }) => id === element);
    if (obstacle) return pick(obstacle.options, state.obstacles[element]?.options);
    const complication = design.complications.find(({ id }) => id === element);
    if (complication) return pick(complication.options, state.complications[element]?.options);
    const opportunity = design.opportunities.find(({ id }) => id === element);
    if (opportunity) return pick(opportunity.options, state.opportunities[element]?.options);
    const activity = design.preparation.activities.find(({ id }) => id === element);
    if (activity) return pick(activity.options, state.preparation.activities[element]?.options, activity);
    return undefined;
}

export interface WayLinkContext {
    runId: string;
    label: string;
    sluggify: (text: string) => string;
}

/**
 * The roll link of one way through, with the DC the GM view shows for it (overrides and the DC increase applied), so
 * that the outcome pf2e records is the one Apply applies. For a preparation activity this reads the run although its
 * card does not: the DC stays inside the link text, off the screen for players (`showDC:gm`).
 */
export function wayLink(
    design: Design,
    state: RunState,
    way: { element: string; option: string },
    context: WayLinkContext,
): RollLink | undefined {
    const found = findOption(design, state, way.element, way.option);
    if (!found) return undefined;
    return rollLink(found.option.roll, {
        dc: found.state.dc.value,
        secret: rollsSecret(found.option, found.activity),
        rollOption: rollOptionFor(context.runId, way.element, way.option),
        label: context.label,
        sluggify: context.sluggify,
    });
}

/** One line of the GM-only footer. */
export interface CardDc {
    element: string;
    option: string;
    roll: Roll;
    approach: string;
    dc: number;
}

function elementsOf(design: Design, subject: CardSubject): { id: string; options: CheckOption[] }[] {
    const byId = <T extends { id: string }>(list: T[], id: string) => list.filter((element) => element.id === id);
    switch (subject.kind) {
        case 'obstacle':
            return byId(design.obstacles, subject.id);
        case 'complication':
            return byId(design.complications, subject.id);
        case 'opportunity':
            return byId(design.opportunities, subject.id);
        case 'objective': {
            const obstacles = design.objectives.find(({ id }) => id === subject.id)?.obstacles ?? [];
            return design.obstacles.filter(({ id }) => obstacles.includes(id));
        }
        case 'preparation':
            return design.preparation.activities;
        case 'howItWorks':
            return [];
    }
}

/** Every DC of a card, closed options included, for the GM's footer. Never for a player. */
export function cardDcs(design: Design, state: RunState, subject: CardSubject): CardDc[] {
    return elementsOf(design, subject).flatMap(({ id, options }) =>
        options.flatMap(({ id: option, roll, approach }) => {
            const found = findOption(design, state, id, option);
            return found ? [{ element: id, option, roll, approach, dc: found.state.dc.value }] : [];
        }),
    );
}
