import type { GmViewInput, PcChip } from './input';

/** "Has acted" for each PC this round. End round clears it. */
export function hasActedModel({ members, hasActed }: GmViewInput): (PcChip & { acted: boolean })[] {
    return members.map(({ id, name }) => ({ id, name, picked: false, acted: hasActed.includes(id) }));
}
