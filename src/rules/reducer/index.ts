import { inReplayOrder } from '../events';
import type { Party } from '../party';
import type { Design } from '../schema/design';
import type { Log } from '../schema/run';
import { factsOf } from './facts';
import { applyEvent } from './handlers';
import { missingReference } from './orphans';
import { openReplay } from './replay';
import { milestonesOf, newMilestones, settle } from './settle';
import type { LogEntry, RunState } from './state';
import { runState } from './view';

/**
 * The state of a run, replayed from its log against a design and a party. Nothing here is stored: undoing an event,
 * importing a changed design or changing the party gives a new state by replaying the same log.
 */
export function reduce(design: Design, party: Party, log: Log): RunState {
    const replay = openReplay(design, party);
    const facts = factsOf(replay);
    settle(replay, facts);
    let achieved = milestonesOf(replay);

    const entries = inReplayOrder(log).map((event): LogEntry => {
        const entry: LogEntry = { event, round: replay.ledger.round, changes: [] };
        if (event.undone) return entry;
        const missing = missingReference(replay, event);
        if (missing) return { ...entry, missing };

        replay.event = event;
        replay.changes = entry.changes;
        replay.grantsByEffect = 0;
        applyEvent(event, replay);
        settle(replay, facts);
        const now = milestonesOf(replay);
        entry.changes.push(...newMilestones(replay, achieved, now));
        achieved = now;
        return entry;
    });

    return runState(replay, facts, entries);
}
