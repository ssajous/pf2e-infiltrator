import { byKind } from '../kinds';
import type { Effect } from '../schema/effects';
import { changeAp, jumpToBand, jumpToNextBand } from './awareness';
import { triggerComplication } from './complications';
import { grantByEffect } from './edge-points';
import { setFlag } from './flags';
import { earnIp } from './progress';
import type { Replay } from './replay';
import { startTimer } from './timers';
import type { Reminder } from './state';

/** What an effect needs to know about the event that carries it. */
interface EffectContext {
    /** The PC the event belongs to, who receives IP that an effect gives to an individual obstacle. */
    pc?: string;
}

/** A reminder is never applied. It is noted where it came up, for the GM to read. */
const remind = (reminder: Reminder, replay: Replay): void => {
    replay.changes.push(reminder);
};

const applyEffect = byKind<Effect, [replay: Replay, context: EffectContext], void>({
    ap: ({ pool, amount }, replay) => changeAp(replay, pool, amount),
    jumpToNextBand: (_effect, replay) => jumpToNextBand(replay),
    jumpToBand: ({ band }, replay) => jumpToBand(replay, band),
    ip: ({ obstacle: id, amount }, replay, { pc }) => {
        const obstacle = replay.obstacles.get(id);
        if (obstacle) earnIp(replay, obstacle, amount, pc);
    },
    setFlag: ({ flag, value }, replay) => setFlag(replay, flag, value),
    grantEdgePoint: ({ edgePoint }, replay) => grantByEffect(replay, edgePoint),
    startTimer: ({ timer }, replay) => startTimer(replay, timer),
    // A complication a result sets off falls on the PC of that result.
    triggerComplication: ({ complication }, replay, { pc }) => triggerComplication(replay, complication, pc),
    bonusNote: remind,
    encounterNote: remind,
});

export function applyEffects(replay: Replay, effects: Effect[], context: EffectContext = {}): void {
    for (const effect of effects) applyEffect(effect, replay, context);
}
