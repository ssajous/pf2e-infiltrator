import { evaluateCondition } from '../conditions';
import { byKind } from '../kinds';
import { ipPerEarner } from '../obstacle-ip';
import { resolveScaled } from '../scaled';
import type { Completion, Objective } from '../schema/objectives';
import type { Obstacle } from '../schema/obstacles';
import { type Replay, memberIds, pairKey } from './replay';
import type { PcProgress } from './state';

/** Who holds the IP of a group obstacle. No PC id is empty, so it cannot collide with one. */
const PARTY_POOL = '';

export const ipNeeded = (replay: Replay, obstacle: Obstacle): number =>
    ipPerEarner(obstacle, replay.party.members.length);

const ipOf = ({ ledger }: Replay, obstacle: Obstacle, earner: string): number =>
    ledger.ip.get(obstacle.id)?.get(earner) ?? 0;

/**
 * Adds IP to an obstacle, never past what it needs and never below 0. On an individual obstacle the IP belongs to
 * one PC, so without a PC there is nothing to add it to.
 */
export function earnIp(replay: Replay, obstacle: Obstacle, amount: number, pc?: string): void {
    const earner = obstacle.scope === 'group' ? PARTY_POOL : pc;
    if (earner === undefined) return;
    const before = ipOf(replay, obstacle, earner);
    const after = Math.min(Math.max(before + amount, 0), ipNeeded(replay, obstacle));
    if (after === before) return;
    const earners = replay.ledger.ip.get(obstacle.id) ?? new Map<string, number>();
    replay.ledger.ip.set(obstacle.id, earners.set(earner, after));
    const whose = obstacle.scope === 'individual' ? { pc: earner } : {};
    replay.changes.push({ kind: 'ip', obstacle: obstacle.id, amount: after - before, ...whose });
}

/** Overcome whatever its IP: by the GM's mark, or by the obstacle's own condition. */
const overcomeOutright = ({ ledger }: Replay, { id }: Obstacle): boolean =>
    ledger.markedObstacles.has(id) || ledger.autoCompletedObstacles.has(id);

/** A PC's own progress on an individual obstacle. An obstacle overcome outright is done for every PC. */
export function pcProgress(replay: Replay, obstacle: Obstacle, pc: string): PcProgress {
    const ip = ipOf(replay, obstacle, pc);
    return { ip, done: overcomeOutright(replay, obstacle) || ip >= ipNeeded(replay, obstacle) };
}

/** The IP in the pool of a group obstacle. */
export const pooledIp = (replay: Replay, obstacle: Obstacle): number => ipOf(replay, obstacle, PARTY_POOL);

/**
 * A group obstacle is overcome when its pool is full. An individual one is overcome when every member of the party
 * has earned its IP, which is how a PC overcomes it once and only once (GM Core pg. 196 to 199, Obstacles,
 * https://2e.aonprd.com/Rules.aspx?ID=3062). The GM's mark and the obstacle's own `autoComplete` overcome either.
 */
export function isOvercome(replay: Replay, obstacle: Obstacle): boolean {
    if (overcomeOutright(replay, obstacle)) return true;
    if (obstacle.scope === 'group') return pooledIp(replay, obstacle) >= ipNeeded(replay, obstacle);
    const members = memberIds(replay);
    return members.length > 0 && members.every((pc) => pcProgress(replay, obstacle, pc).done);
}

/**
 * What an obstacle counts for toward a pooled IP target: the IP earned on it, or all the IP it needs once it is
 * overcome, however it was overcome. An individual obstacle counts PC by PC.
 */
function ipTowardTarget(replay: Replay, obstacle: Obstacle): number {
    const need = ipNeeded(replay, obstacle);
    if (obstacle.scope === 'group') return isOvercome(replay, obstacle) ? need : pooledIp(replay, obstacle);
    return memberIds(replay)
        .map((pc) => pcProgress(replay, obstacle, pc))
        .reduce((total, { ip, done }) => total + (done ? need : ip), 0);
}

/**
 * A closed obstacle is one the party can no longer attempt: its `closedWhen` holds. It is removed from what an
 * objective still needs. An obstacle that is overcome is never closed, whenever it was overcome.
 */
export function isClosed(replay: Replay, obstacle: Obstacle): boolean {
    const { closedWhen } = obstacle;
    return closedWhen !== undefined && !isOvercome(replay, obstacle) && evaluateCondition(closedWhen, replay.facts);
}

const obstaclesOf = (replay: Replay, objective: Objective): Obstacle[] =>
    objective.obstacles.flatMap((id) => replay.obstacles.get(id) ?? []);

const overcomeCount = (replay: Replay, objective: Objective): number =>
    obstaclesOf(replay, objective).filter((obstacle) => isOvercome(replay, obstacle)).length;

/** A PC is done with a pick-one objective after overcoming any one of its individual obstacles, or by the GM's mark. */
export function pcIsDone(replay: Replay, objective: Objective, pc: string): boolean {
    if (replay.ledger.markedPcs.has(pairKey(objective.id, pc))) return true;
    return obstaclesOf(replay, objective).some(
        (obstacle) => obstacle.scope === 'individual' && pcProgress(replay, obstacle, pc).done,
    );
}

/** The `required` obstacles of an IP target that are not overcome. An obstacle the design lacks is never overcome. */
export function missingRequired(replay: Replay, { completion }: Objective): string[] {
    if (completion.kind !== 'ipTarget') return [];
    return completion.required.filter((id) => {
        const obstacle = replay.obstacles.get(id);
        return !obstacle || !isOvercome(replay, obstacle);
    });
}

/** Adds progress to an objective that no obstacle of the design carries, never below 0. */
export function addOffCard(replay: Replay, objective: string, amount: number): void {
    const { offCard } = replay.ledger;
    const before = offCard.get(objective) ?? 0;
    const after = Math.max(0, before + amount);
    if (after === before) return;
    offCard.set(objective, after);
    replay.changes.push({ kind: 'offCard', objective, amount: after - before });
}

export const offCardProgress = ({ ledger }: Replay, objective: Objective): number =>
    ledger.offCard.get(objective.id) ?? 0;

/** How far an objective is, in the unit of its completion kind, and whether that alone completes it. */
interface ObjectiveTally {
    progress: number;
    target: number;
    met: boolean;
}

const tallyByCompletion = byKind<Completion, [replay: Replay, objective: Objective], ObjectiveTally>({
    // Closed obstacles are no longer needed. An objective with no obstacles left to need is not complete by that
    // alone: only a mark or its own condition completes it.
    allObstacles: (_completion, replay, objective) => {
        const target = obstaclesOf(replay, objective).filter((obstacle) => !isClosed(replay, obstacle)).length;
        const progress = overcomeCount(replay, objective);
        return { progress, target, met: target > 0 && progress === target };
    },
    ipTarget: ({ target: scaled }, replay, objective) => {
        const earned = obstaclesOf(replay, objective).reduce(
            (sum, obstacle) => sum + ipTowardTarget(replay, obstacle),
            0,
        );
        const progress = earned + offCardProgress(replay, objective);
        const target = resolveScaled(scaled, replay.party.members.length);
        return { progress, target, met: progress >= target && missingRequired(replay, objective).length === 0 };
    },
    pickN: ({ count }, replay, objective) => {
        const progress = overcomeCount(replay, objective);
        return { progress, target: count, met: progress >= count };
    },
    eachPcAnyOne: (_completion, replay, objective) => {
        const members = memberIds(replay);
        const progress = members.filter((pc) => pcIsDone(replay, objective, pc)).length;
        return { progress, target: members.length, met: members.length > 0 && progress === members.length };
    },
});

export const objectiveTally = (replay: Replay, objective: Objective): ObjectiveTally =>
    tallyByCompletion(objective.completion, replay, objective);

/**
 * Whether an objective is complete. A condition on one of its own obstacles may ask this very question (an obstacle
 * that closes once its objective is complete), so while the answer is being worked out, the answer is no.
 */
export function isComplete(replay: Replay, objective: Objective): boolean {
    const { ledger, beingCompleted } = replay;
    if (ledger.markedObjectives.has(objective.id) || ledger.autoCompletedObjectives.has(objective.id)) return true;
    if (beingCompleted.has(objective.id)) return false;
    beingCompleted.add(objective.id);
    try {
        return objectiveTally(replay, objective).met;
    } finally {
        beingCompleted.delete(objective.id);
    }
}
