import { inReplayOrder } from '../events';
import type { Party } from '../party';
import type { Design } from '../schema/design';
import type { Log } from '../schema/run';
import { grantRecorded } from './edge-points';
import { withFacts } from './facts';
import { applyEvent } from './handlers';
import { appliesWithoutIt, missingReference } from './orphans';
import { openReplay } from './replay';
import { NOTHING_YET, followThrough } from './aftermath';
import type { LogEntry, RunState } from './state';
import { runState } from './view';

/**
 * The state of a run, replayed from its log against a design and a party. Nothing here is stored: undoing an event,
 * importing a changed design or changing the party gives a new state by replaying the same log.
 */
export function reduce(design: Design, party: Party, log: Log): RunState {
    const replay = withFacts(openReplay(design, party));
    // What already holds when the run opens follows through too. It belongs to no event, so the state notes it.
    const opening = replay.changes;
    let standing = followThrough(replay, NOTHING_YET);

    const entries = inReplayOrder(log).map((event): LogEntry => {
        const entry: LogEntry = { event, round: replay.ledger.round, changes: [] };
        if (event.undone) return entry;
        const missing = missingReference(replay, event);
        if (missing) entry.missing = missing;

        replay.event = event;
        replay.changes = entry.changes;
        replay.grantsByEffect = 0;
        // What the event recorded as granted is held even when the event is an orphan: a held Edge Point never
        // vanishes with a change of the design.
        grantRecorded(replay);
        if (!missing || appliesWithoutIt(event)) applyEvent(event, replay);
        standing = followThrough(replay, standing);
        return entry;
    });

    return runState(replay, opening, entries);
}
