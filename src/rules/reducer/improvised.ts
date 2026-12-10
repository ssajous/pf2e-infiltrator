import type { EventOf } from '../schema/events';
import { changeAp } from './awareness';
import { addOffCard } from './progress';
import { DECLINED, type Replay } from './replay';
import type { ImprovisedState } from './state';

const emptyTally = (): ImprovisedState['tally'] => ({ criticalSuccess: 0, success: 0, failure: 0, criticalFailure: 0 });

/** Defines a check, or redefines it: later results use the new definition, and the tally carries on. */
export function defineImprovised(
    { check, name, objective, effects }: EventOf<'improvisedCheck'>,
    replay: Replay,
): void {
    const { improvised } = replay.ledger;
    improvised.set(check, {
        id: check,
        name,
        ...(objective !== undefined && { objective }),
        effects,
        removed: false,
        tally: improvised.get(check)?.tally ?? emptyTally(),
    });
}

export function removeImprovised({ check }: EventOf<'improvisedCheckRemoved'>, replay: Replay): typeof DECLINED | void {
    const found = replay.ledger.improvised.get(check);
    if (!found || found.removed) return DECLINED;
    found.removed = true;
}

// A failure alerts the house in the open, as it does on an obstacle. An objective the design has lost gets no IP, but
// the result still counts in the tally, which is all a check without an objective keeps.
export function improvisedResult(
    { check, degree }: EventOf<'improvisedResult'>,
    replay: Replay,
): typeof DECLINED | void {
    const found = replay.ledger.improvised.get(check);
    if (!found || found.removed) return DECLINED;
    const { ip, ap } = found.effects[degree];
    if (found.objective !== undefined && replay.objectives.has(found.objective)) {
        addOffCard(replay, found.objective, ip);
    }
    changeAp(replay, 'visible', ap);
    found.tally[degree] += 1;
}
