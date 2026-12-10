import { evaluateCondition } from '../conditions';
import { resolveDc, resolveDifficulty } from '../dc';
import type { Condition } from '../schema/conditions';
import type { Objective } from '../schema/objectives';
import type { Obstacle } from '../schema/obstacles';
import {
    apFloor,
    currentStep,
    dcIncreaseInForce,
    hasReached,
    highestBandStep,
    nextBandStep,
    totalAp,
} from './awareness';
import { clockAmount } from './clock';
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
import type { Replay } from './replay';
import { timerState } from './timers';
import type {
    ApState,
    AwarenessState,
    Change,
    LogEntry,
    ObjectiveState,
    ObstacleState,
    OptionState,
    RunState,
} from './state';

/** A record of what `state` gives for each element, keyed by the element's id. */
const recordById = <Element extends { id: string }, State>(elements: Element[], state: (element: Element) => State) =>
    Object.fromEntries(elements.map((element) => [element.id, state(element)]));

const holds = (replay: Replay, condition: Condition | undefined): boolean =>
    condition !== undefined && evaluateCondition(condition, replay.facts);

function apState(replay: Replay): ApState {
    const { ledger } = replay;
    return { ...ledger.ap, total: totalAp(ledger), floor: apFloor(replay) };
}

function awarenessState(replay: Replay): AwarenessState {
    const { design, ledger, track } = replay;
    const current = currentStep(replay);
    const highest = highestBandStep(replay);
    const next = nextBandStep(replay);
    return {
        track: track.map((step) => ({
            ...step,
            reached: hasReached(ledger, step.from),
            current: step.id === current?.id,
        })),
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

function optionStates(replay: Replay, obstacle: Obstacle): Record<string, OptionState> {
    const { facts } = replay;
    const dcIncrease = dcIncreaseInForce(replay);
    return recordById(obstacle.options, (option) => ({
        dc: resolveDc(option, replay.party, { facts, dcIncrease }),
        difficulty: resolveDifficulty(option, replay.party, facts),
        closed: holds(replay, option.closedWhen),
    }));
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

function obstacleStatus(replay: Replay, obstacle: Obstacle): Pick<ObstacleState, 'status' | 'lock'> {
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
        need: ipNeeded(replay, obstacle),
        ...(obstacle.scope === 'group' && { ip: pooledIp(replay, obstacle) }),
        pcs: recordById(tracked, ({ id }) => pcProgress(replay, obstacle, id)),
        options: optionStates(replay, obstacle),
        pendingOptionEffects: pendingOptionEffects(replay, obstacle),
    };
}

function objectiveState(replay: Replay, objective: Objective): ObjectiveState {
    const { progress, target } = objectiveTally(replay, objective);
    const tracked = objective.completion.kind === 'eachPcAnyOne' ? replay.party.members : [];
    return {
        complete: isComplete(replay, objective),
        skipped: replay.ledger.skippedObjectives.has(objective.id),
        progress,
        target,
        offCard: offCardProgress(replay, objective),
        missingRequired: missingRequired(replay, objective),
        pcs: recordById(tracked, ({ id }) => pcIsDone(replay, objective, id)),
    };
}

// A run with no objectives to complete has not succeeded: there was nothing to do.
function hasSucceeded(replay: Replay): boolean {
    const { design, ledger } = replay;
    const counted = design.objectives.filter(({ id }) => !ledger.skippedObjectives.has(id));
    return counted.length > 0 && counted.every((objective) => isComplete(replay, objective));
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
        opportunities: recordById(design.opportunities, ({ id }) => ({
            fightSinceLastUse: ledger.fightSinceLastUse.get(id) ?? false,
        })),
        timers: recordById(design.timers, (timer) => timerState(replay, timer)),
        edgePoints: ledger.edgePoints,
        attention: ledger.attention.map(({ id }) => ({
            kind: 'timer',
            timer: id,
            effects: design.timers.find((timer) => timer.id === id)?.effects ?? [],
        })),
        opening,
        log,
        orphans: log.filter(({ missing }) => missing !== undefined),
    };
}
