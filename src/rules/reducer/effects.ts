import { type EffectList, grantSource } from '../effect-lists';
import { byKind } from '../kinds';
import type { ApPool, Effect } from '../schema/effects';
import { changeAp, jumpToBand, jumpToNextBand } from './awareness';
import { triggerComplication } from './complications';
import { grantByEffect } from './edge-points';
import { setFlag } from './flags';
import { earnIp } from './progress';
import type { Replay } from './replay';
import { startTimer } from './timers';
import type { Reminder } from './state';

/** What an effect needs to know about the event that carries it. */
export interface EffectContext {
    /** The PC the event belongs to, who receives IP that an effect gives to an individual obstacle. */
    pc?: string;
    /** The PC who holds an Edge Point the effects grant. */
    holder?: string;
    /** The pool every Awareness Point change goes to, a jump's included, whatever pool the effect names. */
    apPool?: ApPool;
}

/** A reminder is never applied. It is noted where it came up, for the GM to read. */
const remind = (reminder: Reminder, replay: Replay): void => {
    replay.changes.push(reminder);
};

/** Where an effect sits in the design. */
interface Place {
    list: EffectList;
    index: number;
}

const applyEffect = byKind<Effect, [replay: Replay, context: EffectContext, place: Place], void>({
    ap: ({ pool, amount }, replay, { apPool }) => changeAp(replay, apPool ?? pool, amount),
    jumpToNextBand: (_effect, replay, { apPool }) => jumpToNextBand(replay, apPool),
    jumpToBand: ({ band }, replay, { apPool }) => jumpToBand(replay, band, apPool),
    ip: ({ obstacle: id, amount }, replay, { pc }) => {
        const obstacle = replay.obstacles.get(id);
        if (obstacle) earnIp(replay, obstacle, amount, pc);
    },
    setFlag: ({ flag, value }, replay) => setFlag(replay, flag, value),
    grantEdgePoint: ({ edgePoint }, replay, { holder }, { list, index }) =>
        grantByEffect(replay, edgePoint, grantSource(list, index), holder),
    startTimer: ({ timer }, replay) => startTimer(replay, timer),
    // A complication a result sets off falls on the PC of that result.
    triggerComplication: ({ complication }, replay, { pc }) => triggerComplication(replay, complication, pc),
    bonusNote: remind,
    encounterNote: remind,
});

/** Applies a list of the design's effects in order. The list says where it is from, which a grant is recorded with. */
export function applyEffects(replay: Replay, list: EffectList, context: EffectContext = {}): void {
    list.effects.forEach((effect, index) => applyEffect(effect, replay, context, { list, index }));
}
