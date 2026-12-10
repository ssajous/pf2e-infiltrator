import { isPoisoned, isUsableOn, spendSuggests } from '../edge-points';
import type { EdgePoint } from '../schema/edge-points';
import type { EventOf } from '../schema/events';
import { changeAp } from './awareness';
import type { Held, Replay } from './replay';
import type { HeldEdgePoint } from './state';

type Moment = Extract<EdgePoint, { kind: 'leaky' }>['hiddenAp']['when'];

// A leaky Edge Point costs hidden Awareness Points at the moment its design names, in the event of that moment.
function leak(replay: Replay, edgePoint: EdgePoint, moment: Moment): void {
    if (edgePoint.kind !== 'leaky' || edgePoint.hiddenAp.when !== moment) return;
    changeAp(replay, 'hidden', edgePoint.hiddenAp.amount);
}

function hold(replay: Replay, held: Pick<Held, 'id' | 'edgePoint' | 'libraryId' | 'holder'>): void {
    const { id, edgePoint, libraryId, holder } = held;
    const grantedBy = replay.event?.id;
    replay.ledger.edgePoints.push({
        id,
        edgePoint,
        ...(libraryId !== undefined && { libraryId }),
        ...(grantedBy !== undefined && { grantedBy }),
        ...(holder !== undefined && { holder }),
        spent: false,
    });
    replay.changes.push({ kind: 'edgePointGranted', edgePoint: id });
    leak(replay, edgePoint, 'gained');
}

/** A grant event is one Edge Point, so the Edge Point takes the id of the event. */
export function grantByEvent(replay: Replay, { id, edgePoint, libraryId, holder }: EventOf<'edgePointGrant'>): void {
    hold(replay, { id, edgePoint, libraryId, holder });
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

/**
 * Grants what an event recorded that its effects granted, under the ids it recorded. With a record, the event's
 * grant effects are passed over: the record is what was granted, whatever the design says now.
 */
export function grantRecorded(replay: Replay): void {
    const { event } = replay;
    // An Edge Point earned in preparation is held by the PC who rolled.
    const holder = event?.kind === 'preparationResult' ? event.pc : undefined;
    for (const { id, edgePoint, libraryId } of event?.granted ?? []) {
        hold(replay, { id, edgePoint, libraryId, holder });
    }
}

/** Grants the Edge Point an effect names: one written in place, or a copy of a library entry the design still has. */
export function grantByEffect(replay: Replay, source: string | EdgePoint, holder?: string): void {
    if (replay.event?.granted !== undefined) return;
    if (typeof source !== 'string') return hold(replay, { id: nextEffectGrantId(replay), edgePoint: source, holder });
    const entry = replay.design.edgeLibrary.find(({ id }) => id === source);
    if (!entry) return;
    const { id: libraryId, ...edgePoint } = entry;
    hold(replay, { id: nextEffectGrantId(replay), edgePoint, libraryId, holder });
}

const heldBy = ({ ledger }: Replay, id: string): Held | undefined => ledger.edgePoints.find((held) => held.id === id);

/** Sets who holds an Edge Point, or with no holder gives it back to the party as a whole. */
export function setHolder(replay: Replay, id: string, holder: string | undefined): void {
    const held = heldBy(replay, id);
    if (!held || held.holder === holder) return;
    if (holder === undefined) delete held.holder;
    else held.holder = holder;
    replay.changes.push({ kind: 'edgePointHolder', edgePoint: id, ...(holder !== undefined && { holder }) });
}

/** Marks an Edge Point used. What it does to the check is the GM's next click; the state says which to offer. */
export function spend(replay: Replay, id: string): void {
    const held = heldBy(replay, id);
    if (!held || held.spent) return;
    held.spent = true;
    replay.changes.push({ kind: 'edgePointSpent', edgePoint: id });
    leak(replay, held.edgePoint, 'spent');
}

export function reveal(replay: Replay, id: string, to: NonNullable<Held['revealedTo']>): void {
    const held = heldBy(replay, id);
    if (!held || held.revealedTo === to) return;
    held.revealedTo = to;
    replay.changes.push({ kind: 'edgePointRevealed', edgePoint: id, to });
}

export const unspentEdgePoints = ({ ledger }: Replay): Held[] => ledger.edgePoints.filter(({ spent }) => !spent);

/** The unspent Edge Points that are meant for a check on this obstacle or complication. */
export function usableEdgePoints(replay: Replay, element: string): string[] {
    return unspentEdgePoints(replay)
        .filter(({ edgePoint }) => isUsableOn(edgePoint, element))
        .map(({ id }) => id);
}

// An Edge Point revealed to its holder has nobody to be revealed to when it has no holder, so everyone sees it.
function revealedTo({ revealedTo: to, holder }: Held): HeldEdgePoint['revealedTo'] {
    return to === 'holder' && holder === undefined ? 'everyone' : to;
}

export function heldEdgePointState(held: Held): HeldEdgePoint {
    const { id, edgePoint, libraryId, grantedBy, holder, spent } = held;
    const shown = revealedTo(held);
    const suggests = spendSuggests(edgePoint);
    return {
        id,
        edgePoint,
        ...(libraryId !== undefined && { libraryId }),
        ...(grantedBy !== undefined && { grantedBy }),
        ...(holder !== undefined && { holder }),
        spent,
        ...(shown !== undefined && { revealedTo: shown }),
        poisoned: isPoisoned(held.edgePoint),
        ...(suggests !== undefined && { suggests }),
    };
}
