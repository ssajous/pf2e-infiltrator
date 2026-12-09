import { byKind } from '../kinds';
import type { EventOf, LogEvent, Phase } from '../schema/events';
import { changeAp } from './awareness';
import { setFlag } from './flags';
import type { Replay } from './replay';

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

/** An event kind the replay does not act on yet. It stays in the log and changes nothing. */
const notReplayedYet = (): void => {};

export const applyEvent = byKind<LogEvent, [replay: Replay], void>({
    start,
    phaseChange: ({ phase }, replay) => setPhase(replay, phase),
    result: notReplayedYet,
    adjustIp: notReplayedYet,
    adjustAp: notReplayedYet,
    adjustProgress: notReplayedYet,
    markPcDone: notReplayedYet,
    markObstacleOvercome: notReplayedYet,
    markObjectiveComplete: notReplayedYet,
    endRound: notReplayedYet,
    clockPause: notReplayedYet,
    apReason: notReplayedYet,
    jump: notReplayedYet,
    flagChange: ({ flag, value }, replay) => setFlag(replay, flag, value),
    edgePointGrant: notReplayedYet,
    edgePointSpend: notReplayedYet,
    edgePointReveal: notReplayedYet,
    complicationTriggered: notReplayedYet,
    complicationDismissed: notReplayedYet,
    complicationResolved: notReplayedYet,
    opportunityResult: notReplayedYet,
    preparationResult: notReplayedYet,
    timerStart: notReplayedYet,
});
