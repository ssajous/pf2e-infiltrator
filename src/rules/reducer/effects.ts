import { byKind } from '../kinds';
import type { Effect } from '../schema/effects';
import { changeAp, jumpToBand, jumpToNextBand } from './awareness';
import { setFlag } from './flags';
import { earnIp } from './progress';
import type { Replay } from './replay';

/** What an effect needs to know about the event that carries it. */
export interface EffectContext {
    /** The PC the event belongs to, who receives IP that an effect gives to an individual obstacle. */
    pc?: string;
}

/** Shown to the GM as a reminder. The rules never apply it. */
const reminderOnly = (): void => {};

/** An effect kind the replay does not apply yet. */
const notAppliedYet = (): void => {};

const applyEffect = byKind<Effect, [replay: Replay, context: EffectContext], void>({
    ap: ({ pool, amount }, replay) => changeAp(replay, pool, amount),
    jumpToNextBand: (_effect, replay) => jumpToNextBand(replay),
    jumpToBand: ({ band }, replay) => jumpToBand(replay, band),
    ip: ({ obstacle: id, amount }, replay, { pc }) => {
        const obstacle = replay.obstacles.get(id);
        if (obstacle) earnIp(replay, obstacle, amount, pc);
    },
    setFlag: ({ flag, value }, replay) => setFlag(replay, flag, value),
    grantEdgePoint: notAppliedYet,
    startTimer: notAppliedYet,
    triggerComplication: notAppliedYet,
    bonusNote: reminderOnly,
    encounterNote: reminderOnly,
});

export function applyEffects(replay: Replay, effects: Effect[], context: EffectContext = {}): void {
    for (const effect of effects) applyEffect(effect, replay, context);
}
