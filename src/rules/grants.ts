import type { Party } from './party';
import { reduce } from './reducer';
import type { Design } from './schema/design';
import type { LogEvent } from './schema/events';
import type { Log } from './schema/run';

/**
 * The event with a record of the Edge Points its effects grant, for the Foundry layer to call on every event before
 * it appends it. A held Edge Point must never change or vanish when the design is imported again, and only what the
 * event itself stores is safe from that. The record is taken by replaying the log with the event at its end, so it
 * holds exactly what the event brings about once it has settled, each Edge Point under the id it will keep and with
 * the grant effect that gave it, so that replay can tell which of them the event still brings about.
 *
 * An event that grants nothing is returned as it is and keeps following the design.
 */
export function withGrantSnapshot<Event extends LogEvent>(design: Design, party: Party, log: Log, event: Event): Event {
    const { edgePoints } = reduce(design, party, { ...log, [event.id]: event });
    const granted = edgePoints.flatMap(({ id, edgePoint, libraryId, grantedBy, source }) =>
        grantedBy === event.id && source
            ? [{ id, edgePoint, ...(libraryId !== undefined && { libraryId }), source }]
            : [],
    );
    return granted.length === 0 ? event : { ...event, granted };
}
