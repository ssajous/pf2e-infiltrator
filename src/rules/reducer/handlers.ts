import { CORE_RESULTS, isSuccess } from '../core-results';
import { ownEffects, resultEffects, successEffects } from '../effect-lists';
import { byKind } from '../kinds';
import type { EventOf, LogEvent, Phase } from '../schema/events';
import { adjustApByHand, changeAp, jumpToBand } from './awareness';
import { clockAmount } from './clock';
import { dismissComplication, nameComplicationPc, triggerComplication } from './complications';
import { applyEffects } from './effects';
import { grantByEvent, reveal, setHolder, spend } from './edge-points';
import { setFlag } from './flags';
import { setObjectiveHidden } from './objective-visibility';
import { earnIp } from './progress';
import { DECLINED, type Replay, pairKey } from './replay';
import {
    adjustComplicationIp,
    complicationGroupResolved,
    complicationResolved,
    extraDay,
    opportunityResult,
    preparationResult,
    resultOnComplication,
} from './side-events';
import type { Change } from './state';
import { clearTimer, dismissTimer, isAsSeen, startTimer, tickTimers } from './timers';

function setPhase(replay: Replay, phase: Phase): void {
    if (replay.ledger.phase === phase) return;
    replay.ledger.phase = phase;
    replay.changes.push({ kind: 'phase', phase });
}

// Only the first start counts, so that a start option's Awareness Points are never added twice. To change the start
// option, the GM undoes the start.
function start({ startOption }: EventOf<'start'>, replay: Replay): typeof DECLINED | void {
    const { design, ledger } = replay;
    if (ledger.started) return DECLINED;
    ledger.started = true;
    setPhase(replay, 'infiltration');
    const option = design.startOptions.find(({ id }) => id === startOption);
    if (!option) return;
    ledger.startOption = option.id;
    ledger.minimumAp = option.minimumAp;
    changeAp(replay, 'visible', option.ap);
    for (const { flag, value } of option.setFlags) setFlag(replay, flag, value);
    for (const objective of option.skipObjectives) ledger.skippedObjectives.add(objective);
}

function result(event: EventOf<'result'>, replay: Replay): void {
    const obstacle = replay.obstacles.get(event.target);
    if (!obstacle) return resultOnComplication(event, replay);
    const { ip, ap } = CORE_RESULTS[event.degree];
    const context = { pc: event.pc };
    earnIp(replay, obstacle, ip, event.pc);
    // A failed check alerts the house in the open: its Awareness Points go to the pool players may be shown.
    changeAp(replay, 'visible', ap);
    applyEffects(replay, resultEffects(obstacle, event.degree), context);

    replay.ledger.unnamedSuccess.delete(obstacle.id);
    if (!isSuccess(event.degree)) return;
    replay.ledger.successes.add(obstacle.id);
    // An option the design no longer has leaves a result on the obstacle alone.
    const option = obstacle.options.find(({ id }) => id === event.option);
    if (!option) {
        replay.ledger.unnamedSuccess.add(obstacle.id);
        return;
    }
    replay.ledger.successes.add(pairKey(obstacle.id, option.id));
    applyEffects(replay, successEffects(obstacle, option), context);
}

// The effects of one option on their own. It is no result: it earns nothing and records no success.
function applyOptionEffect({ target, option: id, pc }: EventOf<'applyOptionEffect'>, replay: Replay): void {
    const obstacle = replay.obstacles.get(target);
    const option = obstacle?.options.find((candidate) => candidate.id === id);
    if (!obstacle || !option) return;
    replay.ledger.unnamedSuccess.delete(target);
    applyEffects(replay, successEffects(obstacle, option), { pc });
}

function adjustIp(event: EventOf<'adjustIp'>, replay: Replay): void {
    const obstacle = replay.obstacles.get(event.obstacle);
    if (!obstacle) return adjustComplicationIp(event, replay);
    earnIp(replay, obstacle, event.amount, event.pc);
}

function adjustProgress({ objective, amount }: EventOf<'adjustProgress'>, replay: Replay): void {
    const { offCard } = replay.ledger;
    const before = offCard.get(objective) ?? 0;
    const after = Math.max(0, before + amount);
    if (after === before) return;
    offCard.set(objective, after);
    replay.changes.push({ kind: 'offCard', objective, amount: after - before });
}

// The clock's points are for the round that ends, so they are added before the round advances. A timer that those
// points start by reaching its threshold starts once the event has settled, and so keeps its full length.
function endRound(_event: EventOf<'endRound'>, replay: Replay): void {
    const { ledger } = replay;
    tickTimers(replay);
    changeAp(replay, 'visible', clockAmount(replay));
    ledger.round += 1;
    ledger.jumpedThisRound = false;
    replay.changes.push({ kind: 'round', round: ledger.round });
}

function clockPause({ paused }: EventOf<'clockPause'>, replay: Replay): void {
    if (replay.ledger.clockPaused === paused) return;
    replay.ledger.clockPaused = paused;
    replay.changes.push({ kind: 'clock', paused });
}

function apReason({ reason: id }: EventOf<'apReason'>, replay: Replay): void {
    const reason = replay.reasons.get(id);
    if (!reason) return;
    applyEffects(replay, ownEffects(reason));
    if (!reason.fight) return;
    for (const opportunity of replay.ledger.fightSinceLastUse.keys()) {
        replay.ledger.fightSinceLastUse.set(opportunity, true);
    }
}

// Only the firing the GM saw has effects to apply: a second click, a click after the End round that fired it was
// undone, or a click on a firing that a later start has since replaced, must apply nothing. The timer is cleared
// before its effects apply, so that an effect can start the same timer again.
function timerEffectsApplied(event: EventOf<'timerEffectsApplied'>, replay: Replay): typeof DECLINED | void {
    const { timer: id, was, startedBy } = event;
    const timer = replay.timers.get(id);
    // Only a fired timer has effects to apply, and only an Apply that was made on one applies them.
    if (!timer || was !== 'fired' || !isAsSeen(replay, id, was, startedBy)) return DECLINED;
    clearTimer(replay, id);
    applyEffects(replay, ownEffects(timer));
}

/** Adds a mark to a set or takes it away, and records the change when the set really changed. */
function mark(replay: Replay, marks: Set<string>, key: string, marked: boolean, change: Change): void {
    if (marks.has(key) === marked) return;
    if (marked) marks.add(key);
    else marks.delete(key);
    replay.changes.push(change);
}

export const applyEvent = byKind<LogEvent, [replay: Replay], typeof DECLINED | void>({
    start,
    phaseChange: ({ phase }, replay) => setPhase(replay, phase),
    result,
    adjustIp,
    adjustAp: ({ pool, amount }, replay) => adjustApByHand(replay, pool, amount),
    adjustProgress,
    markPcDone: ({ objective, pc, marked }, replay) =>
        mark(replay, replay.ledger.markedPcs, pairKey(objective, pc), marked, {
            kind: 'pcMarked',
            objective,
            pc,
            marked,
        }),
    markObstacleOvercome: ({ obstacle, marked }, replay) =>
        mark(replay, replay.ledger.markedObstacles, obstacle, marked, { kind: 'obstacleMarked', obstacle, marked }),
    markObjectiveComplete: ({ objective, marked }, replay) =>
        mark(replay, replay.ledger.markedObjectives, objective, marked, { kind: 'objectiveMarked', objective, marked }),
    endRound,
    clockPause,
    apReason,
    jump: ({ band }, replay) => jumpToBand(replay, band),
    flagChange: ({ flag, value }, replay) => setFlag(replay, flag, value),
    objectiveHidden: ({ objective, hidden }, replay) => setObjectiveHidden(replay, objective, hidden),
    applyOptionEffect,
    edgePointGrant: (event, replay) => grantByEvent(replay, event),
    edgePointHolder: ({ edgePoint, holder }, replay) => setHolder(replay, edgePoint, holder),
    edgePointSpend: ({ edgePoint }, replay) => spend(replay, edgePoint),
    edgePointReveal: ({ edgePoint, to }, replay) => reveal(replay, edgePoint, to),
    complicationTriggered: ({ complication, pc }, replay) => triggerComplication(replay, complication, pc),
    complicationPc: ({ complication, pc }, replay) => nameComplicationPc(replay, complication, pc),
    complicationDismissed: (event, replay) => dismissComplication(replay, event),
    complicationResolved,
    complicationGroupResolved,
    opportunityResult,
    preparationResult,
    extraDay,
    timerStart: ({ timer }, replay) => startTimer(replay, timer),
    timerEffectsApplied,
    timerDismissed: ({ timer, was, startedBy }, replay) => dismissTimer(replay, timer, was, startedBy),
});
