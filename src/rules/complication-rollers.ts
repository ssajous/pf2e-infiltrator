// How a complication takes a result, and who its next result is for, by who rolls on it. The GM view (its attention
// list and its Edge Point follow-up) and the chat Apply button all read these, so they can never disagree.
import type { ComplicationState } from './reducer/state';
import type { Complication } from './schema/complications';

/**
 * A complication with IP is worked on like an obstacle: a result on it earns IP and AP by the core rule, and it
 * resolves when its IP is met (`resultOnComplication`, reducer). Any other complication takes a resolution.
 */
export const takesResultsLikeObstacle = ({ ip }: Pick<Complication, 'ip'>): boolean => ip !== undefined;

type Rollers = Complication['rollers']['kind'];

/** Every PC rolls and the party is scored as one: no single PC's result resolves it. */
export const isGroupScored = (rollers: Rollers): boolean => rollers === 'groupScored';

/**
 * A PC has already had their result on an every-PC complication since it was triggered, as the run's state says it
 * (the replay's own check reads its ledger, `hasFaced` in `reducer/complications.ts`).
 */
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
