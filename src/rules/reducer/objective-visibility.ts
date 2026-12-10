import type { Objective } from '../schema/objectives';
import type { Replay } from './replay';

export function isObjectiveHidden({ ledger }: Replay, objective: Objective): boolean {
    return ledger.hiddenObjectives.get(objective.id) ?? objective.hidden;
}

/** Hides or shows an objective's heading. An objective the design lacks is an orphan and never reaches here. */
export function setObjectiveHidden(replay: Replay, objective: string, hidden: boolean): void {
    const element = replay.design.objectives.find(({ id }) => id === objective);
    if (!element || isObjectiveHidden(replay, element) === hidden) return;
    replay.ledger.hiddenObjectives.set(objective, hidden);
    replay.changes.push({ kind: 'objectiveHidden', objective, hidden });
}
