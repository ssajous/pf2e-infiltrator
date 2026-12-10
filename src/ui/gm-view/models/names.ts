import { type ElementMappers, mapElements } from '../../../rules/elements';
import type { GmViewInput } from './input';

/** What a design calls each element. Thresholds and extra days have no name of their own. */
const NAMES: ElementMappers<[string, string]> = {
    flag: ({ id, label }) => [id, label],
    startOption: ({ id, label }) => [id, label],
    band: ({ id, name }) => [id, name],
    threshold: ({ id }) => [id, id],
    reason: ({ id, label }) => [id, label],
    objective: ({ id, name }) => [id, name],
    obstacle: ({ id, name }) => [id, name],
    complication: ({ id, name }) => [id, name],
    opportunity: ({ id, name }) => [id, name],
    timer: ({ id, name }) => [id, name],
    edgePoint: ({ id, name }) => [id, name],
    extraDay: ({ id }) => [id, id],
    activity: ({ id, name }) => [id, name],
};

export type NameOf = (id: string) => string;

/**
 * The name to show for an id: a design element, a PC, or an Edge Point the party holds. A threshold is shown as its
 * band and where it starts. An id nothing knows is shown as it is.
 */
export function nameLookup({ design, state, members }: GmViewInput): NameOf {
    const names = new Map(mapElements(design, NAMES));
    for (const { id, band, from } of state.awareness.track) names.set(id, `${names.get(band) ?? band} ${from}`);
    for (const { id, name } of members) names.set(id, name);
    for (const { id, edgePoint } of state.edgePoints) names.set(id, edgePoint.name);
    return (id) => names.get(id) ?? id;
}
