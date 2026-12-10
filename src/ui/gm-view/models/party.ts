import type { GmViewInput, PcChip } from './input';
import { blockedBy, blockingComplications } from './objectives';

/** "Has acted" for each PC this round, and whether a waiting complication holds them up. End round clears it. */
export function hasActedModel(
    input: GmViewInput,
): (PcChip & { acted: boolean; blocked: boolean; blockedBy?: string })[] {
    const blocking = blockingComplications(input);
    return input.members.map(({ id, name }) => ({
        id,
        name,
        picked: false,
        acted: input.hasActed.includes(id),
        ...blockedBy(blocking, id),
    }));
}
