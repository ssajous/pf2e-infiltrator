// Who a complication's next result is for, by who rolls on it. The GM view's attention list and the chat Apply button
// both read these, so the two can never disagree.
import type { ComplicationState } from '../../../rules/reducer/state';
import type { Complication } from '../../../rules/schema/complications';

type Rollers = Complication['rollers']['kind'];

/** Every PC rolls and the party is scored as one: no single PC's result resolves it. */
export const isGroupScored = (rollers: Rollers): boolean => rollers === 'groupScored';

/** A PC has already had their result on an every-PC complication since it was triggered. */
export const hasFaced = (rollers: Rollers, state: ComplicationState, pc: string): boolean =>
    rollers === 'everyPc' && state.resolvedPcs.includes(pc);

/**
 * The PC the next result is for: the one a one-PC complication falls on when that is known, else the candidate (the
 * PC the GM picked, or who rolled). Nobody for a group-scored complication.
 */
export function resultPc(
    rollers: Rollers,
    state: ComplicationState,
    candidate: string | undefined,
): string | undefined {
    if (isGroupScored(rollers)) return undefined;
    if (rollers === 'onePc') return state.pc ?? candidate;
    return candidate;
}

/** A result on it must name a PC: anyone rolls on it, and it has a check (one with no check needs nobody named). */
export const resultNeedsPc = (complication: Complication): boolean =>
    !isGroupScored(complication.rollers.kind) && complication.options.length > 0;
