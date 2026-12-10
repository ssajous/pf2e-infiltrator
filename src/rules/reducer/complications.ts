import { complicationIpNeeded } from '../obstacle-ip';
import type { Degree } from '../schema/common';
import type { Complication } from '../schema/complications';
import type { EventOf } from '../schema/events';
import { dcIncreaseInForce } from './awareness';
import { usableEdgePoints } from './edge-points';
import { optionStates } from './options';
import { type Activation, DECLINED, type Replay, memberIds } from './replay';
import type { ComplicationState } from './state';

const ipNeeded = (replay: Replay, complication: Complication): number | undefined =>
    complicationIpNeeded(complication, replay.party.members.length);

/**
 * Puts a complication the design has before the GM. One that is already waiting is left as it is: a trigger or an
 * effect never moves it to another PC.
 */
export function triggerComplication(replay: Replay, id: string, pc?: string): void {
    const { ledger } = replay;
    if (!replay.complications.has(id) || ledger.waiting.has(id)) return;
    const whose = pc === undefined ? {} : { pc };
    const by = replay.event?.id;
    ledger.waiting.set(id, { ...whose, ...(by !== undefined && { by }), ip: 0, resolvedPcs: [] });
    ledger.attention.push({ kind: 'complication', id });
    ledger.timesTriggered.set(id, (ledger.timesTriggered.get(id) ?? 0) + 1);
    replay.changes.push({ kind: 'complicationTriggered', complication: id, ...whose });
}

/** Names the PC a waiting complication falls on. A complication that is not waiting has no PC to name. */
export function nameComplicationPc(replay: Replay, id: string, pc: string): void {
    const waiting = replay.ledger.waiting.get(id);
    if (!waiting || waiting.pc === pc) return;
    waiting.pc = pc;
    replay.changes.push({ kind: 'complicationPc', complication: id, pc });
}

function standDown({ ledger }: Replay, id: string): boolean {
    ledger.attention = ledger.attention.filter((item) => !(item.kind === 'complication' && item.id === id));
    return ledger.waiting.delete(id);
}

/** The event that triggered a waiting complication, or null for one triggered as the run opened. */
const triggerOf = ({ by }: Activation): string | null => by ?? null;

/**
 * Takes a waiting complication away without resolving it, when it is the one the GM dismissed: it waited then, and
 * it waits now because of the event the dismissal names. A dismissal made of a complication that was not waiting
 * dismissed nothing, and one that waits because of another event is not the one the GM saw.
 */
export function dismissComplication(
    replay: Replay,
    { complication: id, was, triggeredBy }: EventOf<'complicationDismissed'>,
): typeof DECLINED | void {
    const waiting = replay.ledger.waiting.get(id);
    if (was !== 'waiting' || !waiting || triggerOf(waiting) !== triggeredBy) return DECLINED;
    standDown(replay, id);
    replay.changes.push({ kind: 'complicationDismissed', complication: id });
}

/**
 * Resolves a complication, waiting or not: the GM may resolve one that was never triggered. `degree` is the degree a
 * group of rollers was judged to have, which the change records so the log can say it.
 */
export function resolveComplication(replay: Replay, id: string, degree?: Degree): void {
    const { ledger } = replay;
    standDown(replay, id);
    ledger.timesResolved.set(id, (ledger.timesResolved.get(id) ?? 0) + 1);
    replay.changes.push({ kind: 'complicationResolved', complication: id, ...(degree !== undefined && { degree }) });
}

export const isWaiting = ({ ledger }: Replay, id: string): boolean => ledger.waiting.has(id);

/** Whether a PC has already had their result on a waiting complication. */
export const hasFaced = ({ ledger }: Replay, id: string, pc: string): boolean =>
    ledger.waiting.get(id)?.resolvedPcs.includes(pc) ?? false;

/** Notes that a PC has had their result on a waiting complication. */
export function notePcFaced({ ledger }: Replay, id: string, pc: string): void {
    ledger.waiting.get(id)?.resolvedPcs.push(pc);
}

/** Whether every party member has had their result on a waiting complication. */
export function hasEveryPcFaced(replay: Replay, id: string): boolean {
    const faced = replay.ledger.waiting.get(id)?.resolvedPcs ?? [];
    return memberIds(replay).every((member) => faced.includes(member));
}

/**
 * Adds IP to a waiting complication that has IP, never past what it needs and never below 0. True once its IP is
 * met. A complication that is not waiting has nothing to earn toward.
 */
export function earnComplicationIp(replay: Replay, complication: Complication, amount: number): boolean {
    const waiting = replay.ledger.waiting.get(complication.id);
    const need = ipNeeded(replay, complication);
    if (!waiting || need === undefined) return false;
    const earned = Math.min(Math.max(waiting.ip + amount, 0), need) - waiting.ip;
    waiting.ip += earned;
    if (earned !== 0) replay.changes.push({ kind: 'complicationIp', complication: complication.id, amount: earned });
    return waiting.ip >= need;
}

/** Who cannot work on obstacles while the complication waits, by what the design says it blocks. */
const BLOCKED: Record<
    Complication['blocks'],
    (replay: Replay, complication: Complication, waiting: Activation) => string[]
> = {
    none: () => [],
    everyPc: (replay) => memberIds(replay),
    // The PCs who still have to roll: the one it falls on, when that is known, or everyone who has not faced it.
    rollers: (replay, { rollers }, { pc, resolvedPcs }) => {
        if (rollers.kind !== 'onePc') return memberIds(replay).filter((member) => !resolvedPcs.includes(member));
        return pc === undefined ? [] : [pc];
    },
};

export function complicationState(replay: Replay, complication: Complication): ComplicationState {
    const { design, ledger } = replay;
    const waiting = ledger.waiting.get(complication.id);
    const need = ipNeeded(replay, complication);
    const raised = design.awareness.dcIncreaseAppliesTo === 'obstaclesAndComplications';
    return {
        ...(waiting ? { active: true, triggeredBy: triggerOf(waiting) } : { active: false }),
        timesTriggered: ledger.timesTriggered.get(complication.id) ?? 0,
        timesResolved: ledger.timesResolved.get(complication.id) ?? 0,
        ...(waiting?.pc !== undefined && { pc: waiting.pc }),
        blocked: waiting ? BLOCKED[complication.blocks](replay, complication, waiting) : [],
        resolvedPcs: waiting?.resolvedPcs ?? [],
        ...(need !== undefined && { ip: waiting?.ip ?? 0, need }),
        options: optionStates(replay, complication.options, raised ? dcIncreaseInForce(replay) : 0),
        usableEdgePoints: usableEdgePoints(replay, complication.id),
    };
}
