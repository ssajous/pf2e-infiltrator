import { inReplayOrder } from '../events';
import { hasGrant } from '../effect-lists';
import type { Party } from '../party';
import type { Design } from '../schema/design';
import type { LogEvent } from '../schema/events';
import type { Log } from '../schema/run';
import { grantWhatTheDesignLost, lastRecordsOfOnce } from './edge-points';
import { withFacts } from './facts';
import { applyEvent } from './handlers';
import { appliesWithoutIt, missingReference } from './orphans';
import { DECLINED, type RecordedGrant, type Replay, openReplay } from './replay';
import { NOTHING_YET, followThrough } from './aftermath';
import type { LogEntry, RunState } from './state';
import { recordedWhile } from './recorded-while';
import { runState } from './view';

/**
 * A chat message is applied once (spec section 11): the first live event that carries it claims it, whatever that
 * event did, and any later live event that carries the same message is declined. Two GMs, or two copies of one
 * message, pressing Apply at once still give one result. Undoing the first event frees the message.
 */
function claimsMessageAgain(event: LogEvent, { ledger }: Replay): boolean {
    const message = 'message' in event ? event.message : undefined;
    if (message === undefined) return false;
    if (ledger.claimedMessages.has(message)) return true;
    ledger.claimedMessages.add(message);
    return false;
}

/** One replay of a log, and the events that the run as it stood gave nothing to do. */
interface Replayed {
    state: RunState;
    declined: LogEvent[];
}

/** `standingFor` are the records that stand for a grant that fires once, when the design has lost it. */
function replayOnce(design: Design, party: Party, events: LogEvent[], standingFor: RecordedGrant[]): Replayed {
    const replay = withFacts(openReplay(design, party));
    // What already holds when the run opens follows through too. It belongs to no event, so the state notes it.
    const opening = replay.changes;
    let standing = followThrough(replay, NOTHING_YET);
    replay.lastRecordsOfOnce = standingFor;
    const declined: LogEvent[] = [];

    const entries = events.map((event): LogEntry => {
        const entry: LogEntry = { event, round: replay.ledger.round, changes: [] };
        if (event.undone) return entry;
        const missing = missingReference(replay, event);
        if (missing) entry.missing = missing;

        replay.event = event;
        replay.changes = entry.changes;
        replay.grantsByEffect = 0;
        replay.unclaimed = [...(event.granted ?? [])];
        const against = missing ? undefined : recordedWhile(replay, event);
        if (against) entry.recordedWhile = against;
        const isDeclined =
            claimsMessageAgain(event, replay) ||
            ((!missing || appliesWithoutIt(event)) && applyEvent(event, replay) === DECLINED);
        if (isDeclined) {
            declined.push(event);
            entry.declined = true;
        }
        standing = followThrough(replay, standing);
        // What the event recorded as granted, and the design has since lost the grant effect for, stays held. That
        // holds for an orphan too, whose own element usually took the grant effect with it. An event that the run
        // left with nothing to do grants nothing, whether an undo took its ground away or a re-import did: the
        // second loses what the event had granted, and what it acted on waits again (spec section 7).
        if (!isDeclined && grantWhatTheDesignLost(replay)) standing = followThrough(replay, standing);
        return entry;
    });

    return { state: runState(replay, opening, entries), declined };
}

/** Whether an event holds one of the records that stand for a grant the design has lost. */
const standsForALostGrant = (design: Design, standingFor: RecordedGrant[], { granted = [] }: LogEvent): boolean =>
    granted.some((record) => standingFor.includes(record) && !hasGrant(design, record.origin));

/**
 * The state of a run, replayed from its log against a design and a party. Nothing here is stored: undoing an event,
 * importing a changed design or changing the party gives a new state by replaying the same log.
 *
 * A record can only stand for a grant that fires once if replay applies the event that holds it, and which events
 * replay declines is only known by replaying. So when an event whose record stands for a grant the design has lost
 * turns out to be declined, the choice is made again without that event and the log is replayed once more. That
 * is rare: it takes two events that recorded the same grant, the later of them declined, and a design that has
 * since lost the grant. While the design has the grant, the choice changes nothing and the log is replayed once.
 */
export function reduce(design: Design, party: Party, log: Log): RunState {
    const events = inReplayOrder(log);
    const setAside = new Set<LogEvent>();
    for (;;) {
        const standingFor = lastRecordsOfOnce(events.filter((event) => !setAside.has(event)));
        const { state, declined } = replayOnce(design, party, events, standingFor);
        const chosenInVain = declined.filter((event) => standsForALostGrant(design, standingFor, event));
        if (chosenInVain.length === 0) return state;
        for (const event of chosenInVain) setAside.add(event);
    }
}
