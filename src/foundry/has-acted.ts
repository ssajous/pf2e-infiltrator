import { actingPc } from '../rules/acting';
import type { LogEvent, Phase } from '../rules/schema/events';

/** Who has acted this round after one PC is marked as having acted, or not. The order PCs acted in is kept. */
export function withActed(hasActed: readonly string[], pc: string, acted: boolean): string[] {
    const others = hasActed.filter((id) => id !== pc);
    return acted ? [...others, pc] : others;
}

/**
 * Who has acted once an event is appended: the list with the event's acting PC added. Undefined when nothing changes,
 * which is in preparation (the round's turns only count during the infiltration), for an event with no acting PC,
 * and for a PC already marked.
 */
export function hasActedAfter(phase: Phase, hasActed: readonly string[], event: LogEvent): string[] | undefined {
    const pc = actingPc(event);
    if (phase !== 'infiltration' || pc === undefined || hasActed.includes(pc)) return undefined;
    return withActed(hasActed, pc, true);
}
