import { isPoisoned, isUsableOn, spendSuggests } from '../edge-points';
import type { EdgePoint } from '../schema/edge-points';
import type { EventOf } from '../schema/events';
import { changeAp } from './awareness';
import type { Held, Replay } from './replay';
import type { HeldEdgePoint } from './state';

type Recorded = NonNullable<EventOf<'start'>['granted']>[number];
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
        revealedToEveryone: false,
        revealedToPcs: [],
    });
    replay.changes.push({ kind: 'edgePointGranted', edgePoint: id });
    leak(replay, edgePoint, 'gained');
}

/** A grant event is one Edge Point, so the Edge Point takes the id of the event. */
export function grantByEvent(replay: Replay, { id, edgePoint, libraryId, holder }: EventOf<'edgePointGrant'>): void {
    hold(replay, { id, edgePoint, libraryId, holder });
}

// An Edge Point earned in preparation is held by the PC who rolled.
const holderByEvent = ({ event }: Replay): string | undefined =>
    event?.kind === 'preparationResult' ? event.pc : undefined;

/**
 * Grants the Edge Point an effect names. One event can grant several, so each takes the event's id and its number
 * among them. Event ids hold no hyphen, which keeps these ids apart from those of grant events. An Edge Point
 * granted before any event has no event id in front of the hyphen.
 *
 * When the event recorded what it granted, the record stands in for the design: the grant effect that fires first
 * gives the first Edge Point recorded, and so on, each at the moment its effect fires, and an effect beyond the
 * record gives nothing. Without a record it is a copy of the library entry the design has now, or the Edge Point
 * the effect writes out.
 */
export function grantByEffect(replay: Replay, source: string | EdgePoint, holder?: string): void {
    const record = replay.event?.granted;
    if (record) return grantNextOfRecord(replay, record, holder);
    const named = namedInDesign(replay, source);
    if (!named) return;
    replay.grantsByEffect += 1;
    hold(replay, { id: `${replay.event?.id ?? ''}-${replay.grantsByEffect}`, ...named, holder });
}

/** The Edge Point a grant effect names: the one it writes out, or a copy of the library entry, if the design has it. */
function namedInDesign(
    { design }: Replay,
    source: string | EdgePoint,
): Pick<Held, 'edgePoint' | 'libraryId'> | undefined {
    if (typeof source !== 'string') return { edgePoint: source };
    const entry = design.edgeLibrary.find(({ id }) => id === source);
    if (!entry) return undefined;
    const { id: libraryId, ...edgePoint } = entry;
    return { edgePoint, libraryId };
}

function grantNextOfRecord(replay: Replay, record: Recorded[], holder: string | undefined): void {
    const next = record[replay.grantsByEffect];
    replay.grantsByEffect += 1;
    if (next) hold(replay, { ...next, holder });
}

/**
 * Grants what the event recorded and no effect gave: the design no longer has the effect, or the event is an orphan.
 * A held Edge Point never vanishes with a change of the design. True when it granted anything.
 */
export function grantRestOfRecord(replay: Replay): boolean {
    const rest = (replay.event?.granted ?? []).slice(replay.grantsByEffect);
    replay.grantsByEffect += rest.length;
    for (const record of rest) hold(replay, { ...record, holder: holderByEvent(replay) });
    return rest.length > 0;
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

/**
 * Reveals an Edge Point's truth. Whom it is revealed to is settled here, when the GM reveals it: to everyone, or to
 * the PC who holds it at this moment, or to everyone when nobody holds it. A reveal stays with whoever was told. A
 * later change of holder tells nobody new and takes the knowledge from nobody. Reveals add up.
 */
export function reveal(replay: Replay, id: string, to: EventOf<'edgePointReveal'>['to']): void {
    const held = heldBy(replay, id);
    if (!held || held.revealedToEveryone) return;
    const pc = to === 'holder' ? held.holder : undefined;
    if (pc === undefined) {
        held.revealedToEveryone = true;
        replay.changes.push({ kind: 'edgePointRevealed', edgePoint: id, to: 'everyone' });
    } else if (!held.revealedToPcs.includes(pc)) {
        held.revealedToPcs.push(pc);
        replay.changes.push({ kind: 'edgePointRevealed', edgePoint: id, to: 'holder', pc });
    }
}

export const unspentEdgePoints = ({ ledger }: Replay): Held[] => ledger.edgePoints.filter(({ spent }) => !spent);

/** The unspent Edge Points that are meant for a check on this obstacle or complication. */
export function usableEdgePoints(replay: Replay, element: string): string[] {
    return unspentEdgePoints(replay)
        .filter(({ edgePoint }) => isUsableOn(edgePoint, element))
        .map(({ id }) => id);
}

function revealedTo({ revealedToEveryone, revealedToPcs }: Held): HeldEdgePoint['revealedTo'] {
    if (revealedToEveryone) return 'everyone';
    return revealedToPcs.length > 0 ? [...revealedToPcs] : undefined;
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
