import { isPoisoned, isUsableOn, spendSuggests } from '../edge-points';
import { firesOncePerRun, hasGrant } from '../effect-lists';
import type { EdgePoint } from '../schema/edge-points';
import type { EventOf, GrantOrigin, LogEvent } from '../schema/events';
import { changeAp } from './awareness';
import type { Held, RecordedGrant, Replay } from './replay';
import type { HeldEdgePoint } from './state';

type Moment = Extract<EdgePoint, { kind: 'leaky' }>['hiddenAp']['when'];

// A leaky Edge Point costs hidden Awareness Points at the moment its design names, in the event of that moment.
function leak(replay: Replay, edgePoint: EdgePoint, moment: Moment): void {
    if (edgePoint.kind !== 'leaky' || edgePoint.hiddenAp.when !== moment) return;
    changeAp(replay, 'hidden', edgePoint.hiddenAp.amount);
}

function hold(replay: Replay, held: Pick<Held, 'id' | 'edgePoint' | 'libraryId' | 'origin' | 'holder'>): void {
    const { id, edgePoint, libraryId, origin, holder } = held;
    const grantedBy = replay.event?.id;
    replay.ledger.edgePoints.push({
        id,
        edgePoint,
        ...(libraryId !== undefined && { libraryId }),
        ...(grantedBy !== undefined && { grantedBy }),
        ...(origin !== undefined && { origin }),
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
 * Grants the Edge Point a grant effect names. One event can grant several, so each takes the event's id and its
 * number among them. Event ids hold no hyphen, which keeps these ids apart from those of grant events. An Edge
 * Point granted before any event has no event id in front of the hyphen.
 *
 * When the event recorded what it granted, the record stands in for the design: the effect gives the Edge Point
 * recorded for it, at the moment it fires, and an effect the record does not know gives nothing. Without a record
 * the Edge Point is a copy of the library entry the design has now, or the one the effect writes out.
 */
export function grantByEffect(replay: Replay, named: string | EdgePoint, origin: GrantOrigin, holder?: string): void {
    if (replay.event?.granted) return grantAsRecorded(replay, origin, holder);
    const edgePoint = namedInDesign(replay, named);
    if (!edgePoint) return;
    replay.grantsByEffect += 1;
    hold(replay, { id: `${replay.event?.id ?? ''}-${replay.grantsByEffect}`, ...edgePoint, origin, holder });
}

/** The Edge Point a grant effect names: the one it writes out, or a copy of the library entry, if the design has it. */
function namedInDesign(
    { design }: Replay,
    named: string | EdgePoint,
): Pick<Held, 'edgePoint' | 'libraryId'> | undefined {
    if (typeof named !== 'string') return { edgePoint: named };
    const entry = design.edgeLibrary.find(({ id }) => id === named);
    if (!entry) return undefined;
    const { id: libraryId, ...edgePoint } = entry;
    return { edgePoint, libraryId };
}

const isFrom = (origin: GrantOrigin, other: GrantOrigin): boolean =>
    origin.element === other.element && origin.list === other.list && origin.grant === other.grant;

/**
 * For every grant effect that fires once in a run, the record of it that counts when the design has dropped the
 * effect: the one of the last live event that recorded it, among the events given. `reduce` leaves out of them an
 * event that replay declines, whose record could not be granted.
 *
 * Several events can only have recorded such an effect because the log changed between them: an earlier event was
 * undone and a later one completed the obstacle in its place, or two GMs completed it without seeing each other.
 * While the design has the effect, replay picks the one event that fires it. Once the design has dropped it
 * nothing fires, and every one of those records would be granted. The last one is the one that held before the
 * design changed in the first case. In the second it is the same Edge Point under the id of the later event.
 */
export function lastRecordsOfOnce(events: LogEvent[]): RecordedGrant[] {
    const records = events.filter(({ undone }) => !undone).flatMap(({ granted = [] }) => granted);
    const once = records.filter(({ origin }) => firesOncePerRun(origin));
    return once.filter(
        (recorded, index) => !once.slice(index + 1).some(({ origin }) => isFrom(origin, recorded.origin)),
    );
}

const countsWhenLost = (replay: Replay, recorded: RecordedGrant): boolean =>
    !firesOncePerRun(recorded.origin) || replay.lastRecordsOfOnce.includes(recorded);

function grantAsRecorded(replay: Replay, origin: GrantOrigin, holder: string | undefined): void {
    const index = replay.unclaimed.findIndex((recorded) => isFrom(recorded.origin, origin));
    if (index < 0) return;
    const [recorded] = replay.unclaimed.splice(index, 1);
    hold(replay, { ...recorded, holder });
}

/**
 * Grants what the event recorded, no grant effect gave, and the design has no grant effect for any more: a held
 * Edge Point stays held when the grant effect that gave it is edited or removed. True when it granted anything.
 *
 * A recorded Edge Point whose grant effect the design still has, and which did not fire, is not granted. Either
 * the log changed (an earlier event was undone, and this event no longer brings the grant about) or the design did
 * (a re-import kept the effect but stopped it firing here). Replay cannot tell the two apart, and for the first
 * not granting is right, so the second loses the Edge Point: the exception that spec section 7 states. The other
 * side of the first is an event with no record that brings the grant about now, in the other's place. It grants
 * from the design as it is, because nothing was recorded for it, and an event that has a record gives nothing for
 * a grant its record does not know.
 */
export function grantWhatTheDesignLost(replay: Replay): boolean {
    const lost = replay.unclaimed.filter(
        (recorded) => !hasGrant(replay.design, recorded.origin) && countsWhenLost(replay, recorded),
    );
    // The rest stays to be claimed: holding these can set off a grant effect the design still has.
    replay.unclaimed = replay.unclaimed.filter((recorded) => !lost.includes(recorded));
    for (const recorded of lost) hold(replay, { ...recorded, holder: holderByEvent(replay) });
    return lost.length > 0;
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
    const { id, edgePoint, libraryId, grantedBy, origin, holder, spent } = held;
    const shown = revealedTo(held);
    const suggests = spendSuggests(edgePoint);
    return {
        id,
        edgePoint,
        ...(libraryId !== undefined && { libraryId }),
        ...(grantedBy !== undefined && { grantedBy }),
        ...(origin !== undefined && { origin }),
        ...(holder !== undefined && { holder }),
        spent,
        ...(shown !== undefined && { revealedTo: shown }),
        poisoned: isPoisoned(held.edgePoint),
        ...(suggests !== undefined && { suggests }),
    };
}
