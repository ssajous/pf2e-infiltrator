import { resolveScaled } from '../scaled';
import type { Complication } from '../schema/complications';
import { dcIncreaseInForce } from './awareness';
import { optionStates } from './options';
import type { Activation, Replay } from './replay';
import type { ComplicationState } from './state';

const complicationOf = ({ design }: Replay, id: string): Complication | undefined =>
    design.complications.find((complication) => complication.id === id);

const memberIds = ({ party }: Replay): string[] => party.members.map(({ id }) => id);

const ipNeeded = (replay: Replay, { ip }: Complication): number | undefined =>
    ip === undefined ? undefined : resolveScaled(ip, replay.party.members.length);

/**
 * Puts a complication the design has before the GM. One that is already waiting is left as it is: a trigger or an
 * effect never moves it to another PC.
 */
export function triggerComplication(replay: Replay, id: string, pc?: string): void {
    const { ledger } = replay;
    if (!complicationOf(replay, id) || ledger.complications.has(id)) return;
    const whose = pc === undefined ? {} : { pc };
    ledger.complications.set(id, { ...whose, ip: 0, resolvedPcs: [] });
    ledger.attention.push({ kind: 'complication', id });
    ledger.timesTriggered.set(id, (ledger.timesTriggered.get(id) ?? 0) + 1);
    replay.changes.push({ kind: 'complicationTriggered', complication: id, ...whose });
}

/**
 * The GM triggers a complication by hand. On one that is already waiting, the only news can be which PC it falls
 * on, and only the GM can say that: it is how a complication a threshold triggered gets its PC.
 */
export function triggerByHand(replay: Replay, id: string, pc?: string): void {
    const waiting = replay.ledger.complications.get(id);
    if (!waiting) return triggerComplication(replay, id, pc);
    if (pc === undefined || waiting.pc === pc) return;
    waiting.pc = pc;
    replay.changes.push({ kind: 'complicationTriggered', complication: id, pc });
}

function standDown({ ledger }: Replay, id: string): boolean {
    ledger.attention = ledger.attention.filter((item) => !(item.kind === 'complication' && item.id === id));
    return ledger.complications.delete(id);
}

/** Takes a waiting complication away without resolving it. */
export function dismissComplication(replay: Replay, id: string): void {
    if (standDown(replay, id)) replay.changes.push({ kind: 'complicationDismissed', complication: id });
}

/** Resolves a complication, waiting or not: the GM may resolve one that was never triggered. */
export function resolveComplication(replay: Replay, id: string): void {
    const { ledger } = replay;
    standDown(replay, id);
    ledger.timesResolved.set(id, (ledger.timesResolved.get(id) ?? 0) + 1);
    replay.changes.push({ kind: 'complicationResolved', complication: id });
}

/** Notes that a PC has faced a waiting complication that every PC must face. True once every party member has. */
export function hasEveryPcFaced(replay: Replay, id: string, pc: string): boolean {
    const waiting = replay.ledger.complications.get(id);
    if (!waiting) return true;
    if (!waiting.resolvedPcs.includes(pc)) waiting.resolvedPcs.push(pc);
    return memberIds(replay).every((member) => waiting.resolvedPcs.includes(member));
}

/**
 * Adds IP to a waiting complication that has IP, never past what it needs. True once its IP is met. A complication
 * that is not waiting has nothing to earn toward.
 */
export function earnComplicationIp(replay: Replay, complication: Complication, amount: number): boolean {
    const waiting = replay.ledger.complications.get(complication.id);
    const need = ipNeeded(replay, complication);
    if (!waiting || need === undefined) return false;
    const earned = Math.min(waiting.ip + amount, need) - waiting.ip;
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
    const waiting = ledger.complications.get(complication.id);
    const need = ipNeeded(replay, complication);
    const raised = design.awareness.dcIncreaseAppliesTo === 'obstaclesAndComplications';
    return {
        active: waiting !== undefined,
        timesTriggered: ledger.timesTriggered.get(complication.id) ?? 0,
        timesResolved: ledger.timesResolved.get(complication.id) ?? 0,
        ...(waiting?.pc !== undefined && { pc: waiting.pc }),
        blocked: waiting ? BLOCKED[complication.blocks](replay, complication, waiting) : [],
        resolvedPcs: waiting?.resolvedPcs ?? [],
        ...(need !== undefined && { ip: waiting?.ip ?? 0, need }),
        options: optionStates(replay, complication.options, raised ? dcIncreaseInForce(replay) : 0),
    };
}
