import { CORE_RESULTS, isSuccess } from '../core-results';
import { groupDegree } from '../group-scoring';
import type { CheckOption, Result, Results } from '../schema/checks';
import type { Degree } from '../schema/common';
import type { Complication } from '../schema/complications';
import type { EventOf } from '../schema/events';
import { changeAp } from './awareness';
import {
    earnComplicationIp,
    hasEveryPcFaced,
    hasFaced,
    isWaiting,
    notePcFaced,
    resolveComplication,
} from './complications';
import { applyEffects } from './effects';
import { noteUse } from './opportunities';
import { type Replay, pairKey } from './replay';

/** A complication or an opportunity, as far as its check goes. */
interface SideEvent {
    id: string;
    options: CheckOption[];
    results: Results;
    automaticResult?: Result;
}

/** How a check on a side event came out. With no degree there was no check, and the automatic result applies. */
interface Outcome {
    degree?: Degree;
    option?: string;
    pc?: string;
}

/**
 * Applies what the design gives for the outcome, in the same log entry, because here the context is known: the
 * result's effects, and on a success the effects of the option the result named.
 */
function applyOutcome(replay: Replay, element: SideEvent, { degree, option, pc }: Outcome): void {
    const result = degree === undefined ? element.automaticResult : element.results[degree];
    applyEffects(replay, result?.effects ?? [], { pc });
    if (degree === undefined || !isSuccess(degree)) return;
    const named = element.options.find(({ id }) => id === option);
    if (!named) return;
    replay.ledger.successes.add(pairKey(element.id, named.id));
    applyEffects(replay, named.onSuccess, { pc });
}

const complicationOf = ({ design }: Replay, id: string): Complication | undefined =>
    design.complications.find((complication) => complication.id === id);

/**
 * A waiting complication that every PC must face takes one result from each party member and stays until all have
 * theirs. A second result for the same PC is a slip of the hand and applies nothing.
 */
function facesItAlone(event: EventOf<'complicationResolved'>, replay: Replay, complication: Complication): boolean {
    return complication.rollers.kind === 'everyPc' && event.pc !== undefined && isWaiting(replay, complication.id);
}

/**
 * A complication is resolved before its result applies, so that a result can trigger the same complication again.
 * A result that names no PC resolves it for everyone, and the GM may resolve one that is not waiting.
 */
export function complicationResolved(event: EventOf<'complicationResolved'>, replay: Replay): void {
    const complication = complicationOf(replay, event.complication);
    if (!complication) return;
    if (event.pc !== undefined && facesItAlone(event, replay, complication)) {
        if (hasFaced(replay, complication.id, event.pc)) return;
        notePcFaced(replay, complication.id, event.pc);
        if (hasEveryPcFaced(replay, complication.id)) resolveComplication(replay, complication.id);
    } else resolveComplication(replay, complication.id);
    applyOutcome(replay, complication, event);
}

/** Every PC rolled and the party is judged as one. A share the design has no rule for resolves with no result. */
export function complicationGroupResolved(event: EventOf<'complicationGroupResolved'>, replay: Replay): void {
    const complication = complicationOf(replay, event.complication);
    if (!complication) return;
    const rules = complication.rollers.kind === 'groupScored' ? complication.rollers.rules : [];
    const degree = groupDegree(rules, event.successes, event.rollers);
    resolveComplication(replay, complication.id);
    if (degree !== undefined) applyOutcome(replay, complication, { degree });
}

/** The GM changes the IP of a waiting complication by hand. Like a result, meeting its need resolves it. */
export function adjustComplicationIp({ obstacle: id, amount }: EventOf<'adjustIp'>, replay: Replay): void {
    const complication = complicationOf(replay, id);
    if (complication && earnComplicationIp(replay, complication, amount)) resolveComplication(replay, id);
}

/**
 * A complication with IP is worked on like an obstacle: a result on it earns IP and Awareness Points by the core
 * rule, and it resolves when its IP is met. A complication without IP is resolved, not worked on, so a result on it
 * means nothing.
 */
export function resultOnComplication(event: EventOf<'result'>, replay: Replay): void {
    const complication = complicationOf(replay, event.target);
    if (!complication || complication.ip === undefined) return;
    const { ip, ap } = CORE_RESULTS[event.degree];
    const met = earnComplicationIp(replay, complication, ip);
    changeAp(replay, 'visible', ap);
    if (met) resolveComplication(replay, complication.id);
    applyOutcome(replay, complication, event);
}

/**
 * An opportunity gives no IP and has no core result: an attempt brings what the design gives for its outcome and
 * nothing else. It applies whether or not the opportunity is available, which is only a hint to the GM.
 */
export function opportunityResult(event: EventOf<'opportunityResult'>, replay: Replay): void {
    const opportunity = replay.design.opportunities.find(({ id }) => id === event.opportunity);
    if (!opportunity) return;
    noteUse(replay, opportunity, event.degree);
    applyOutcome(replay, opportunity, event);
}
