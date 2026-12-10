import type { GmViewInput, PcChip } from './input';
import { blockedBy, blockingComplications } from './objectives';

export type PartyStatus = 'toAct' | 'acted' | 'held';

/** A waiting complication that holds a PC up comes first: they cannot act, whatever else is marked. */
const statusOf = (blocked: boolean, acted: boolean): PartyStatus => (blocked ? 'held' : acted ? 'acted' : 'toAct');

/** "Has acted" for each PC this round, and whether a waiting complication holds them up. End round clears it. */
export function hasActedModel(
    input: GmViewInput,
): (PcChip & { acted: boolean; blocked: boolean; blockedBy?: string; status: PartyStatus })[] {
    const blocking = blockingComplications(input);
    return input.members.map(({ id, name }) => {
        const acted = input.hasActed.includes(id);
        const held = blockedBy(blocking, id);
        return { id, name, picked: false, acted, ...held, status: statusOf(held.blocked, acted) };
    });
}
