import type { Party } from './party';
import { reduce } from './reducer';
import type { Design } from './schema/design';
import type { LogEvent } from './schema/events';
import type { Log } from './schema/run';

/**
 * The event with a record of the Edge Points its effects grant, for the Foundry layer to call on every event before
 * it appends it. A held Edge Point must not change when the design is imported again, nor vanish because its library
 * entry or its grant effect was edited or removed, and only what the event itself stores is safe from that. It is
 * still lost when a re-import makes the event no longer apply, or keeps the grant effect but stops it firing in the
 * event (spec section 7). The record is taken by replaying the log with the event at its end, so it
 * holds exactly what the event brings about once it has settled, each Edge Point under the id it will keep and with
 * the grant effect that gave it, so that replay can tell which of them the event still brings about.
 *
 * An event that grants nothing is returned as it is and keeps following the design.
 */
export function withGrantSnapshot<Event extends LogEvent>(design: Design, party: Party, log: Log, event: Event): Event {
    const { edgePoints } = reduce(design, party, { ...log, [event.id]: event });
    const granted = edgePoints.flatMap(({ id, edgePoint, libraryId, grantedBy, origin }) =>
        grantedBy === event.id && origin
            ? [{ id, edgePoint, ...(libraryId !== undefined && { libraryId }), origin }]
            : [],
    );
    return granted.length === 0 ? event : { ...event, granted };
}
