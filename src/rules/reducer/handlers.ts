import { CORE_RESULTS, isSuccess } from '../core-results';
import { byKind } from '../kinds';
import type { EventOf, LogEvent, Phase } from '../schema/events';
import { adjustApByHand, changeAp, jumpToBand, jumpToNextBand, totalAp } from './awareness';
import { clockAmount } from './clock';
import { applyEffects } from './effects';
import { grantByEvent } from './edge-points';
import { setFlag } from './flags';
import { earnIp } from './progress';
import { type Replay, pairKey } from './replay';
import type { Change } from './state';
import { clearTimer, startTimer, tickTimers } from './timers';

function setPhase(replay: Replay, phase: Phase): void {
    if (replay.ledger.phase === phase) return;
    replay.ledger.phase = phase;
    replay.changes.push({ kind: 'phase', phase });
}

// Only the first start counts, so that a start option's Awareness Points are never added twice. To change the start
// option, the GM undoes the start.
function start({ startOption }: EventOf<'start'>, replay: Replay): void {
    const { design, ledger } = replay;
    if (ledger.started) return;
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

// A result on a complication that has IP reaches this handler too. It is not replayed yet, so only obstacles count.
function result(event: EventOf<'result'>, replay: Replay): void {
    const obstacle = replay.obstacles.get(event.target);
    if (!obstacle) return;
    const { ip, ap } = CORE_RESULTS[event.degree];
    const context = { pc: event.pc };
    earnIp(replay, obstacle, ip, event.pc);
    // A failed check alerts the house in the open: its Awareness Points go to the pool players may be shown.
    changeAp(replay, 'visible', ap);
    applyEffects(replay, obstacle.results[event.degree]?.effects ?? [], context);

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
    applyEffects(replay, option.onSuccess, context);
}

// The effects of one option on their own. It is no result: it earns nothing and records no success.
function applyOptionEffect({ target, option: id }: EventOf<'applyOptionEffect'>, replay: Replay): void {
    const option = replay.obstacles.get(target)?.options.find((candidate) => candidate.id === id);
    if (!option) return;
    replay.ledger.unnamedSuccess.delete(target);
    applyEffects(replay, option.onSuccess);
}

function adjustIp({ obstacle: id, amount, pc }: EventOf<'adjustIp'>, replay: Replay): void {
    const obstacle = replay.obstacles.get(id);
    if (obstacle) earnIp(replay, obstacle, amount, pc);
}

function adjustProgress({ objective, amount }: EventOf<'adjustProgress'>, replay: Replay): void {
    const { offCard } = replay.ledger;
    const before = offCard.get(objective) ?? 0;
    const after = Math.max(0, before + amount);
    if (after === before) return;
    offCard.set(objective, after);
    replay.changes.push({ kind: 'offCard', objective, amount: after - before });
}

// Timers count the round that ends before the clock adds its points for it, so a timer that those points start
// keeps its full length. The points are added before the round advances.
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
    const reason = replay.design.awareness.reasons.find((candidate) => candidate.id === id);
    if (!reason) return;
    applyEffects(replay, reason.effects);
    if (!reason.fight) return;
    for (const opportunity of replay.ledger.fightSinceLastUse.keys()) {
        replay.ledger.fightSinceLastUse.set(opportunity, true);
    }
}

// Only a jump the GM makes counts toward one jump per encounter, and only when it moved the total: a jump made by
// an effect is the design's doing, and a jump with nowhere to go has no effect at all.
function jump({ band }: EventOf<'jump'>, replay: Replay): void {
    const before = totalAp(replay.ledger);
    if (band === undefined) jumpToNextBand(replay);
    else jumpToBand(replay, band);
    if (totalAp(replay.ledger) > before) replay.ledger.jumpedThisRound = true;
}

// The opportunity itself is not replayed yet. Its use is noted, so that a fight can make it available again.
function opportunityResult({ opportunity }: EventOf<'opportunityResult'>, replay: Replay): void {
    replay.ledger.fightSinceLastUse.set(opportunity, false);
}

// The timer is cleared before its effects apply, so that an effect can start the same timer again.
function timerEffectsApplied({ timer: id }: EventOf<'timerEffectsApplied'>, replay: Replay): void {
    const timer = replay.design.timers.find((candidate) => candidate.id === id);
    if (!timer) return;
    clearTimer(replay, id);
    applyEffects(replay, timer.effects);
}

/** Adds a mark to a set or takes it away, and records the change when the set really changed. */
function mark(replay: Replay, marks: Set<string>, key: string, marked: boolean, change: Change): void {
    if (marks.has(key) === marked) return;
    if (marked) marks.add(key);
    else marks.delete(key);
    replay.changes.push(change);
}

/** An event kind the replay does not act on yet. It stays in the log and changes nothing. */
const notReplayedYet = (): void => {};

export const applyEvent = byKind<LogEvent, [replay: Replay], void>({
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
    jump,
    flagChange: ({ flag, value }, replay) => setFlag(replay, flag, value),
    applyOptionEffect,
    edgePointGrant: (event, replay) => grantByEvent(replay, event),
    edgePointSpend: notReplayedYet,
    edgePointReveal: notReplayedYet,
    complicationTriggered: notReplayedYet,
    complicationDismissed: notReplayedYet,
    complicationResolved: notReplayedYet,
    complicationGroupResolved: notReplayedYet,
    opportunityResult,
    preparationResult: notReplayedYet,
    timerStart: ({ timer }, replay) => startTimer(replay, timer),
    timerEffectsApplied,
    timerDismissed: ({ timer }, replay) => clearTimer(replay, timer),
});
