import { hasReached } from '../awareness';
import { evaluateCondition } from '../conditions';
import type { Trigger } from '../schema/complications';
import type { Objective } from '../schema/objectives';
import type { Obstacle } from '../schema/obstacles';
import { apFloor, currentStep, dcIncreaseInForce, highestBandStep, nextBandStep, totalAp } from './awareness';
import { clockAmount } from './clock';
import { complicationState } from './complications';
import { heldEdgePointState, usableEdgePoints } from './edge-points';
import { opportunityState } from './opportunities';
import { holds, optionStates } from './options';
import { preparationState } from './preparation';
import {
    ipNeeded,
    isClosed,
    isComplete,
    isOvercome,
    missingRequired,
    objectiveTally,
    offCardProgress,
    pcIsDone,
    pcProgress,
    pooledIp,
} from './progress';
import { type Replay, pairKey } from './replay';
import { timerState } from './timers';
import type {
    ApState,
    AttentionItem,
    AwarenessState,
    BandState,
    Change,
    LogEntry,
    ObjectiveState,
    ObstacleState,
    RunState,
    TrackStep,
} from './state';
import { isObjectiveHidden } from './objective-visibility';

/** A record of what `state` gives for each element, keyed by the element's id. */
const recordById = <Element extends { id: string }, State>(elements: Element[], state: (element: Element) => State) =>
    Object.fromEntries(elements.map((element) => [element.id, state(element)]));

function apState(replay: Replay): ApState {
    const { ledger } = replay;
    return { ...ledger.ap, total: totalAp(ledger), floor: apFloor(replay) };
}

/** The complications that trigger the first time one of the thresholds is reached, in the design's order. */
function firstTimeAt({ design }: Replay, thresholds: string[]): string[] {
    const waitsThere = (trigger: Trigger) =>
        trigger.kind === 'thresholdFirstReached' && thresholds.includes(trigger.threshold);
    return design.complications.filter(({ triggers }) => triggers.some(waitsThere)).map(({ id }) => id);
}

function bandStates(replay: Replay, steps: TrackStep[]): BandState[] {
    return replay.design.awareness.bands.map(({ id }) => {
        const own = steps.filter(({ band }) => band === id);
        const first = own.at(0);
        return {
            id,
            ...(first && { from: first.from }),
            reached: first?.reached ?? false,
            current: own.some(({ current }) => current),
            firstTime: firstTimeAt(
                replay,
                own.map((step) => step.id),
            ),
        };
    });
}

function awarenessState(replay: Replay): AwarenessState {
    const { design, ledger, track } = replay;
    const current = currentStep(replay);
    const highest = highestBandStep(replay);
    const next = nextBandStep(replay);
    const steps = track.map((step) => ({
        ...step,
        reached: hasReached(ledger, step.from),
        current: step.id === current?.id,
        firstTime: firstTimeAt(replay, [step.id]),
    }));
    return {
        track: steps,
        bands: bandStates(replay, steps),
        ...(current && { threshold: current.id, band: current.band }),
        ...(highest && { highestBand: highest.band }),
        dcIncrease: dcIncreaseInForce(replay),
        failAt: design.awareness.failAt,
        jump: {
            ...(next && { target: { band: next.band, ap: next.from - totalAp(ledger) } }),
            needsConfirmation: design.awareness.jump.oncePerEncounter && ledger.jumpedThisRound,
        },
    };
}

/** The first earlier obstacle of a strictly ordered objective still to be overcome. A closed one is stepped over. */
function waitsFor(replay: Replay, obstacle: Obstacle): string | undefined {
    for (const { order, obstacles } of replay.design.objectives) {
        const position = obstacles.indexOf(obstacle.id);
        if (order !== 'strict' || position < 0) continue;
        const earlier = obstacles.slice(0, position).flatMap((id) => replay.obstacles.get(id) ?? []);
        const blocking = earlier.find((before) => !isOvercome(replay, before) && !isClosed(replay, before));
        if (blocking) return blocking.id;
    }
    return undefined;
}

export function obstacleStatus(replay: Replay, obstacle: Obstacle): Pick<ObstacleState, 'status' | 'lock'> {
    if (isOvercome(replay, obstacle)) return { status: 'overcome' };
    if (isClosed(replay, obstacle)) return { status: 'closed' };
    const { condition } = obstacle.requirements;
    if (condition && !evaluateCondition(condition, replay.facts))
        return { status: 'locked', lock: { by: 'requirements' } };
    const after = waitsFor(replay, obstacle);
    if (after !== undefined) return { status: 'locked', lock: { by: 'order', after } };
    return { status: 'open' };
}

function pendingOptionEffects(replay: Replay, obstacle: Obstacle): string[] {
    if (!replay.ledger.unnamedSuccess.has(obstacle.id)) return [];
    return obstacle.options
        .filter((option) => option.onSuccess.length > 0 && !holds(replay, option.closedWhen))
        .map(({ id }) => id);
}

function obstacleState(replay: Replay, obstacle: Obstacle): ObstacleState {
    const tracked = obstacle.scope === 'individual' ? replay.party.members : [];
    return {
        ...obstacleStatus(replay, obstacle),
        scope: obstacle.scope,
        marked: replay.ledger.markedObstacles.has(obstacle.id),
        need: ipNeeded(replay, obstacle),
        ...(obstacle.scope === 'group' && { ip: pooledIp(replay, obstacle) }),
        pcs: recordById(tracked, ({ id }) => pcProgress(replay, obstacle, id)),
        options: optionStates(replay, obstacle.options, dcIncreaseInForce(replay)),
        usableEdgePoints: usableEdgePoints(replay, obstacle.id),
        pendingOptionEffects: pendingOptionEffects(replay, obstacle),
    };
}

function objectiveState(replay: Replay, objective: Objective): ObjectiveState {
    const { progress, target } = objectiveTally(replay, objective);
    const tracked = objective.completion.kind === 'eachPcAnyOne' ? replay.party.members : [];
    return {
        complete: isComplete(replay, objective),
        hidden: isObjectiveHidden(replay, objective),
        marked: replay.ledger.markedObjectives.has(objective.id),
        skipped: replay.ledger.skippedObjectives.has(objective.id),
        progress,
        target,
        offCard: offCardProgress(replay, objective),
        missingRequired: missingRequired(replay, objective),
        pcs: recordById(tracked, ({ id }) => pcIsDone(replay, objective, id)),
        markedPcs: tracked
            .filter(({ id }) => replay.ledger.markedPcs.has(pairKey(objective.id, id)))
            .map(({ id }) => id),
    };
}

// A run with no objectives to complete has not succeeded: there was nothing to do.
function hasSucceeded(replay: Replay): boolean {
    const { design, ledger } = replay;
    const counted = design.objectives.filter(({ id }) => !ledger.skippedObjectives.has(id));
    return counted.length > 0 && counted.every((objective) => isComplete(replay, objective));
}

function attentionItems({ timers, ledger }: Replay): AttentionItem[] {
    return ledger.attention.map(({ kind, id }) => {
        if (kind === 'complication') return { kind, complication: id };
        return { kind, timer: id, effects: timers.get(id)?.effects ?? [] };
    });
}

export function runState(replay: Replay, opening: Change[], log: LogEntry[]): RunState {
    const { design, ledger } = replay;
    return {
        phase: ledger.phase,
        succeeded: hasSucceeded(replay),
        failed: hasReached(ledger, design.awareness.failAt),
        started: ledger.started,
        ...(ledger.startOption !== undefined && { startOption: ledger.startOption }),
        round: ledger.round,
        clock: { paused: ledger.clockPaused, nextAmount: clockAmount(replay) },
        ap: apState(replay),
        awareness: awarenessState(replay),
        flags: Object.fromEntries(ledger.flags),
        objectives: recordById(design.objectives, (objective) => objectiveState(replay, objective)),
        obstacles: recordById(design.obstacles, (obstacle) => obstacleState(replay, obstacle)),
        complications: recordById(design.complications, (complication) => complicationState(replay, complication)),
        opportunities: recordById(design.opportunities, (opportunity) => opportunityState(replay, opportunity)),
        timers: recordById(design.timers, (timer) => timerState(replay, timer)),
        preparation: preparationState(replay),
        edgePoints: ledger.edgePoints.map(heldEdgePointState),
        improvised: [...ledger.improvised.values()].map((check) => ({ ...check, tally: { ...check.tally } })),
        attention: attentionItems(replay),
        opening,
        log,
        orphans: log.filter(({ missing }) => missing !== undefined),
    };
}
