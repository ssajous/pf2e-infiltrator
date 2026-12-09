import type { EdgePoint } from '../schema/edge-points';
import type { EventOf } from '../schema/events';
import type { Replay } from './replay';

function hold(replay: Replay, id: string, edgePoint: EdgePoint, libraryId: string | undefined): void {
    const grantedBy = replay.event?.id;
    replay.ledger.edgePoints.push({
        id,
        edgePoint,
        ...(libraryId !== undefined && { libraryId }),
        ...(grantedBy !== undefined && { grantedBy }),
    });
    replay.changes.push({ kind: 'edgePointGranted', edgePoint: id });
}

/** A grant event is one Edge Point, so the Edge Point takes the id of the event. */
export function grantByEvent(replay: Replay, { id, edgePoint, libraryId }: EventOf<'edgePointGrant'>): void {
    hold(replay, id, edgePoint, libraryId);
}

/**
 * One event can grant several Edge Points through its effects, so each takes the event's id and its number among
 * them. Event ids hold no hyphen, which keeps the two kinds of id apart. An Edge Point granted before any event has
 * no event id in front of the hyphen.
 */
function nextEffectGrantId(replay: Replay): string {
    replay.grantsByEffect += 1;
    return `${replay.event?.id ?? ''}-${replay.grantsByEffect}`;
}

/** Grants the Edge Point an effect names: one written in place, or a copy of a library entry the design still has. */
export function grantByEffect(replay: Replay, source: string | EdgePoint): void {
    if (typeof source !== 'string') return hold(replay, nextEffectGrantId(replay), source, undefined);
    const entry = replay.design.edgeLibrary.find(({ id }) => id === source);
    if (!entry) return;
    const { id: libraryId, ...edgePoint } = entry;
    hold(replay, nextEffectGrantId(replay), edgePoint, libraryId);
}
