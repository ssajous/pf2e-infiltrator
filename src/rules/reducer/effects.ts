import { byKind } from '../kinds';
import type { Effect } from '../schema/effects';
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
    ap: notAppliedYet,
    jumpToNextBand: notAppliedYet,
    jumpToBand: notAppliedYet,
    ip: notAppliedYet,
    setFlag: notAppliedYet,
    grantEdgePoint: notAppliedYet,
    startTimer: notAppliedYet,
    triggerComplication: notAppliedYet,
    bonusNote: reminderOnly,
    encounterNote: reminderOnly,
});

export function applyEffects(replay: Replay, effects: Effect[], context: EffectContext = {}): void {
    for (const effect of effects) applyEffect(effect, replay, context);
}
