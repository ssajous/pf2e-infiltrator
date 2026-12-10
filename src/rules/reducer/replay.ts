import { opensInPreparation } from '../phases';
import { type TrackThreshold, thresholdTrack } from '../awareness';
import { initialFlags } from '../flags';
import type { ConditionFacts } from '../conditions';
import { type ElementKind, type ElementReference, definedIn, elementIds } from '../elements';
import type { Party } from '../party';
import type { Design } from '../schema/design';
import type { EdgePoint } from '../schema/edge-points';
import type { ApPool } from '../schema/effects';
import type { EventOf, GrantOrigin, LogEvent, Phase } from '../schema/events';
import type { Complication } from '../schema/complications';
import type { Objective } from '../schema/objectives';
import type { Obstacle } from '../schema/obstacles';
import type { Opportunity } from '../schema/opportunities';
import type { Activity } from '../schema/preparation';
import type { Timer } from '../schema/timers';
import type { Change, ImprovisedState } from './state';

type Reason = Design['awareness']['reasons'][number];
type ExtraDay = Design['preparation']['extraDays'][number];

/** The facts a replay accumulates. Everything else about a run is worked out from these and the design. */
export interface Ledger {
    phase: Phase;
    started: boolean;
    startOption?: string;
    /** The start option's floor for effect-driven reductions. */
    minimumAp: number;
    skippedObjectives: Set<string>;
    round: number;
    clockPaused: boolean;
    jumpedThisRound: boolean;
    ap: Record<ApPool, number>;
    /** The highest the total has ever been. A band or threshold is reached once this is at or above its start. */
    highestTotalAp: number;
    flags: Map<string, boolean>;
    /** IP by obstacle, then by who earned it: a PC, or the party's pool. */
    ip: Map<string, Map<string, number>>;
    /** Obstacles with a success recorded, and `element:option` pairs with a success that named the option. */
    successes: Set<string>;
    offCard: Map<string, number>;
    markedObstacles: Set<string>;
    markedObjectives: Set<string>;
    /** PCs marked done, as `objective:pc`. */
    markedPcs: Set<string>;
    /** Obstacles whose `autoComplete` has held once, and objectives likewise. They stay complete. */
    autoCompletedObstacles: Set<string>;
    autoCompletedObjectives: Set<string>;
    fightSinceLastUse: Map<string, boolean>;
    /** How often each opportunity has been attempted, and the ones that have succeeded. */
    timesUsed: Map<string, number>;
    succeededOpportunities: Set<string>;
    edgePoints: Held[];
    /** The preparation results so far, in order, and the extra days the party took. */
    preparationResults: EventOf<'preparationResult'>[];
    extraDaysTaken: Set<string>;
    /** Rounds left by timer. A timer that is not in the map is idle; one with no rounds left has fired. */
    roundsLeft: Map<string, number>;
    /** What started each timer that is running or has fired: an event, or null for the opening of the run. */
    startedBy: Map<string, string | null>;
    /** The complications that wait for the GM, and how often each has been triggered and resolved. */
    waiting: Map<string, Activation>;
    timesTriggered: Map<string, number>;
    timesResolved: Map<string, number>;
    /** What waits for the GM, oldest first. */
    attention: { kind: 'timer' | 'complication'; id: string }[];
    /**
     * Obstacles whose last result was a success that named no option. One flag for the obstacle, not one for each
     * success: it is a hint that an option's effects may be owed, and the GM can apply an option's effects at any
     * time, so nothing depends on it being exact.
     */
    unnamedSuccess: Set<string>;
    /** Objectives the GM has hidden or shown, overriding the design's `hidden`. */
    hiddenObjectives: Map<string, boolean>;
    /** The chat messages a live event has carried, each claimed by the first such event. */
    claimedMessages: Set<string>;
    /** The improvised checks by id, in the order they were first defined. */
    improvised: Map<string, ImprovisedState>;
}

/** An Edge Point the party holds, as the replay keeps it. */
export interface Held {
    id: string;
    edgePoint: EdgePoint;
    libraryId?: string;
    grantedBy?: string;
    /** The grant effect that gave it. None for an Edge Point the GM granted by hand. */
    origin?: GrantOrigin;
    holder?: string;
    spent: boolean;
    /** Whom the GM has revealed its truth to: everyone, or the PCs who held it when it was revealed to its holder. */
    revealedToEveryone: boolean;
    revealedToPcs: string[];
}

/** A complication that has been triggered and waits for the GM. */
export interface Activation {
    /** The event that triggered it. None for one that was triggered as the run opened. */
    by?: string;
    /** The PC it falls on, when that is known. */
    pc?: string;
    /** IP earned on it since it was triggered, for a complication that has IP. */
    ip: number;
    /** The PCs who have had their result, for a complication every PC must face. */
    resolvedPcs: string[];
}

/** A replay in progress: the design and party it runs against, the ledger, and what the current event changed. */
export interface Replay {
    design: Design;
    party: Party;
    ids: Record<ElementKind, string[]>;
    /** Whether the design has what a reference names. */
    isDefined: (reference: ElementReference) => boolean;
    track: TrackThreshold[];
    /** The design's elements by id, for the kinds a replay looks up. */
    obstacles: Map<string, Obstacle>;
    objectives: Map<string, Objective>;
    complications: Map<string, Complication>;
    opportunities: Map<string, Opportunity>;
    timers: Map<string, Timer>;
    reasons: Map<string, Reason>;
    activities: Map<string, Activity>;
    extraDays: Map<string, ExtraDay>;
    ledger: Ledger;
    /** What conditions can ask, answered from the replay as it stands when they ask. */
    facts: ConditionFacts;
    /** The event being replayed. None while the run is opened, before the first event. */
    event?: LogEvent;
    changes: Change[];
    /** How many Edge Points the effects of the current event have granted from the design, which numbers their ids. */
    grantsByEffect: number;
    /** What the current event recorded as granted and no grant effect has given yet in this replay. */
    unclaimed: RecordedGrant[];
    /** See `lastRecordsOfOnce`. */
    lastRecordsOfOnce: RecordedGrant[];
    /** The objectives whose completion is being worked out right now, to stop a condition from asking in circles. */
    beingCompleted: Set<string>;
}

/** One Edge Point of an event's record of what it granted. */
export type RecordedGrant = NonNullable<LogEvent['granted']>[number];

const FIRST_ROUND = 1;

function openingPhase(design: Design): Phase {
    return opensInPreparation(design) ? 'preparation' : 'infiltration';
}

function openLedger(design: Design): Ledger {
    return {
        phase: openingPhase(design),
        started: false,
        minimumAp: 0,
        skippedObjectives: new Set(),
        round: FIRST_ROUND,
        clockPaused: false,
        jumpedThisRound: false,
        ap: { visible: 0, hidden: 0 },
        highestTotalAp: 0,
        flags: initialFlags(design),
        ip: new Map(),
        successes: new Set(),
        offCard: new Map(),
        markedObstacles: new Set(),
        markedObjectives: new Set(),
        markedPcs: new Set(),
        autoCompletedObstacles: new Set(),
        autoCompletedObjectives: new Set(),
        fightSinceLastUse: new Map(design.opportunities.map(({ id }) => [id, false])),
        timesUsed: new Map(),
        succeededOpportunities: new Set(),
        edgePoints: [],
        preparationResults: [],
        extraDaysTaken: new Set(),
        roundsLeft: new Map(),
        startedBy: new Map(),
        waiting: new Map(),
        timesTriggered: new Map(),
        timesResolved: new Map(),
        attention: [],
        unnamedSuccess: new Set(),
        hiddenObjectives: new Map(),
        claimedMessages: new Set(),
        improvised: new Map(),
    };
}

const indexById = <Element extends { id: string }>(elements: Element[]) =>
    new Map(elements.map((element) => [element.id, element]));

export function openReplay(design: Design, party: Party): Omit<Replay, 'facts'> {
    return {
        design,
        party,
        ids: elementIds(design),
        isDefined: definedIn(design),
        track: thresholdTrack(design.awareness),
        obstacles: indexById(design.obstacles),
        objectives: indexById(design.objectives),
        complications: indexById(design.complications),
        opportunities: indexById(design.opportunities),
        timers: indexById(design.timers),
        reasons: indexById(design.awareness.reasons),
        activities: indexById(design.preparation.activities),
        extraDays: indexById(design.preparation.extraDays),
        ledger: openLedger(design),
        changes: [],
        grantsByEffect: 0,
        unclaimed: [],
        lastRecordsOfOnce: [],
        beingCompleted: new Set(),
    };
}

/**
 * What an event handler answers when the run as it stands gives the event nothing to do: a second click, or an event
 * whose ground an undo took away. Such an event grants nothing it recorded either.
 */
export const DECLINED = 'declined';

/** The ids of the party's current members. */
export const memberIds = ({ party }: Pick<Replay, 'party'>): string[] => party.members.map(({ id }) => id);

/** The key of something recorded about a pair of ids. The first is a design id, which holds no colon. */
export const pairKey = (first: string, second: string): string => `${first}:${second}`;
