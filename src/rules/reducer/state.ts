import type { TrackThreshold } from '../awareness';
import type { ResolvedDc } from '../dc';
import type { ElementReference } from '../elements';
import type { DifficultyTag } from '../schema/checks';
import type { Degree } from '../schema/common';
import type { EdgePoint } from '../schema/edge-points';
import type { ApPool, Effect } from '../schema/effects';
import type { GrantOrigin, LogEvent, Phase } from '../schema/events';
import type { ImprovisedEffects } from '../schema/improvised';

// Everything here is plain data that survives JSON: no maps, no sets, and no key that is present but undefined. A
// field that does not apply is left out.

interface ClockState {
    paused: boolean;
    /** The Awareness Points the next End round adds: 0 while the clock is paused or switched off. */
    nextAmount: number;
}

export interface ApState {
    visible: number;
    hidden: number;
    total: number;
    /** The lowest total an effect can reduce to. The GM's manual changes are not held by it. */
    floor: number;
}

/** A threshold on the Awareness track and where the run stands against it. */
export interface TrackStep extends TrackThreshold {
    /** The total has been at or above it at some point in the run. */
    reached: boolean;
    /** It is the threshold in force: the last one at or below the total. */
    current: boolean;
    /** The complications that trigger the first time this threshold is reached. */
    firstTime: string[];
}

/** A band on the Awareness track. */
export interface BandState {
    id: string;
    /** Where it starts: its first threshold. Absent for a band with no threshold. */
    from?: number;
    reached: boolean;
    current: boolean;
    /** The complications that trigger the first time any of its thresholds is reached. */
    firstTime: string[];
}

interface JumpState {
    /** Where the jump button goes and the visible AP it adds. Absent in the last band. */
    target?: { band: string; ap: number };
    /**
     * With one jump per encounter on: a jump, by the GM or by an effect, has already moved the total this round, so
     * the jump button should ask first. It informs the button only: a jump in the log always applies.
     */
    needsConfirmation: boolean;
}

export interface AwarenessState {
    track: TrackStep[];
    bands: BandState[];
    /** The threshold in force and its band. Absent while the total is below the first threshold. */
    threshold?: string;
    band?: string;
    /** The highest band the total has ever reached, which the floor holds. */
    highestBand?: string;
    /** The DC increase of the threshold in force. The design says which checks it applies to. */
    dcIncrease: number;
    failAt: number;
    jump: JumpState;
}

export interface OptionState {
    dc: ResolvedDc;
    difficulty: DifficultyTag;
    /** Its `closedWhen` holds, so it is no longer offered. */
    closed: boolean;
}

/** Why an obstacle is locked: its own requirements, or an earlier obstacle of a strictly ordered objective. */
type ObstacleLock = { by: 'requirements' } | { by: 'order'; after: string };

export interface PcProgress {
    ip: number;
    /** The PC has earned the IP the obstacle needs, or the obstacle was overcome outright, which is for everyone. */
    done: boolean;
}

export interface ObstacleState {
    /** A hint for the GM, not a gate: results and adjustments apply whatever the status. */
    status: 'locked' | 'open' | 'overcome' | 'closed';
    /** Present while the status is `locked`. */
    lock?: ObstacleLock;
    /** The GM marked it overcome by hand. It can be overcome through play without the mark. */
    marked: boolean;
    scope: 'group' | 'individual';
    /** The IP it needs, for this party: in its pool for a group obstacle, from each PC for an individual one. */
    need: number;
    /**
     * The IP in the pool of a group obstacle. An individual obstacle has no pool and so no `ip`: its IP is each
     * PC's own, in `pcs`, and each is measured against `need`.
     */
    ip?: number;
    /** For an individual obstacle, each party member's progress by PC id. Empty for a group obstacle. */
    pcs: Record<string, PcProgress>;
    options: Record<string, OptionState>;
    /** The unspent Edge Points meant for a check here, by id. A hint: any Edge Point can be spent anywhere. */
    usableEdgePoints: string[];
    /**
     * The open options whose `onSuccess` effects may be owed: the last result on the obstacle was a success that
     * named no option, so none of them was applied. Empty otherwise. An `applyOptionEffect` event applies one.
     */
    pendingOptionEffects: string[];
}

export interface ObjectiveState {
    complete: boolean;
    /** Its heading is left off the cards. The design gives the starting value, and the GM can change it. */
    hidden: boolean;
    /** The GM marked it complete by hand. It can be complete through play without the mark. */
    marked: boolean;
    skipped: boolean;
    /**
     * How far along it is, in the unit of its completion kind: obstacles overcome (`allObstacles`, `pickN`), IP with
     * off-card progress (`ipTarget`), or PCs who are done (`eachPcAnyOne`).
     */
    progress: number;
    target: number;
    /** The GM's counter for improvised progress. It counts toward an `ipTarget`. */
    offCard: number;
    /** The `required` obstacles of an `ipTarget` that are not yet overcome. */
    missingRequired: string[];
    /** For `eachPcAnyOne`, whether each party member is done, by PC id. Empty for the other kinds. */
    pcs: Record<string, boolean>;
    /** For `eachPcAnyOne`, the party members the GM marked done by hand. Only a mark can be cleared. */
    markedPcs: string[];
}

export interface OpportunityState {
    /** A hint for the GM, not a gate: a result on an opportunity applies whether or not it is available. */
    available: boolean;
    /**
     * Why it is not available: it comes `once` and was `used`, it repeats until it `succeeded`, it is once per
     * fight and there has been `noFight` since its last use, or its `requirements` do not hold.
     */
    unavailable?: 'used' | 'succeeded' | 'noFight' | 'requirements';
    timesUsed: number;
    /** An attempt at it has succeeded. */
    succeeded: boolean;
    /** A fight has happened since the opportunity was last attempted. False until the first fight. */
    fightSinceLastUse: boolean;
    options: Record<string, OptionState>;
}

/** A timer that counts no rounds: never started, or dealt with. */
interface IdleTimer {
    status: 'idle';
}

/** What a timer that is running or has fired says of its start: the event, or null for the opening of the run. */
interface StartedTimer {
    startedBy: string | null;
}

interface RunningTimer extends StartedTimer {
    status: 'running';
    roundsLeft: number;
}

/** A timer whose last round is over. It waits for the GM to apply its effects or dismiss it. */
interface FiredTimer extends StartedTimer {
    status: 'fired';
}

/**
 * A timer as it stands. An Apply or a dismissal is built from the entry the GM acted on, and on replay acts only on
 * a timer in that state and from that start.
 */
export type TimerState = IdleTimer | RunningTimer | FiredTimer;

interface ComplicationCommon {
    timesTriggered: number;
    timesResolved: number;
    /** The PC it falls on, when that is known. */
    pc?: string;
    /** The PCs who cannot work on obstacles while it waits. */
    blocked: string[];
    /** For a complication every PC must face: the PCs who have had their result since it was triggered. */
    resolvedPcs: string[];
    /** For a complication with IP: what has been earned on it since it was triggered, and what it needs. */
    ip?: number;
    need?: number;
    options: Record<string, OptionState>;
    /** The unspent Edge Points meant for a check here, by id. A hint: any Edge Point can be spent anywhere. */
    usableEdgePoints: string[];
}

/**
 * A complication that has been triggered and waits for the GM to resolve or dismiss it. `triggeredBy` is the event
 * that triggered it, or null when it was triggered as the run opened. A dismissal is built from this entry, and
 * clears only this trigger.
 */
interface WaitingComplication extends ComplicationCommon {
    active: true;
    triggeredBy: string | null;
}

interface IdleComplication extends ComplicationCommon {
    active: false;
}

export type ComplicationState = WaitingComplication | IdleComplication;

/**
 * Something waiting for the GM, in the order it came up. A triggered complication is not shown to players until the
 * GM chooses. A fired timer lists the effects the GM can apply.
 */
export type AttentionItem =
    { kind: 'complication'; complication: string } | { kind: 'timer'; timer: string; effects: Effect[] };

/** One result on a preparation activity. */
interface ActivityResultState {
    /** The id of the result's event. */
    event: string;
    pc?: string;
    /** What was really rolled. */
    degree: Degree;
    /** What the players are shown: the design's `fakeAs` for that degree, or the degree itself. */
    shown: Degree;
    option?: string;
}

export interface ActivityState {
    /** A hint for the GM, not a gate: a result on an activity applies whether or not it is available. */
    available: boolean;
    /**
     * Why it is not available: its most `attempts` are used, the party has reached its limit (`partyLimit`), or its
     * `requirements` do not hold. The limit for one PC is not here but in `PreparationState.pcs`.
     */
    unavailable?: 'attempts' | 'partyLimit' | 'requirements';
    attempts: number;
    /** Present when the activity has a most number of attempts, which is for the whole party. */
    attemptsLeft?: number;
    /** The PCs who have attempted it, each once, in the order they first did. */
    attemptedBy: string[];
    /** A result on it was a success by its true degree. */
    succeeded: boolean;
    results: ActivityResultState[];
    options: Record<string, OptionState>;
}

export interface PreparationState {
    /** Preparation is over: the run has left the preparation phase. */
    locked: boolean;
    /** The days of preparation so far: the first, and each extra day taken. Limits are for one day each. */
    days: number;
    /** Every preparation result so far, whoever rolled. */
    attempts: number;
    /** What is left of the party's limit over the days so far. Absent when the design sets no party limit. */
    attemptsLeft?: number;
    /** The party's limit over the days so far. Absent when the design sets none. */
    partyLimit?: number;
    /** Each party member's attempts, and what is left of the limit for one PC when the design sets one. */
    pcs: Record<string, { attempts: number; attemptsLeft?: number }>;
    activities: Record<string, ActivityState>;
    extraDays: Record<string, { taken: boolean }>;
}

/** An Edge Point the party holds. Its id is stable across replays of the same log. */
export interface HeldEdgePoint {
    /** The id of the grant event, or that of the event whose effect granted it, a hyphen and its number. */
    id: string;
    edgePoint: EdgePoint;
    /** The library entry it was copied from. */
    libraryId?: string;
    /** The event that granted it. Absent when it was granted before any event. */
    grantedBy?: string;
    /** The grant effect of the design that gave it. Absent when the GM granted it by hand. */
    origin?: GrantOrigin;
    /** The PC who earned it. Edge Points are the party's; a holder is only whose it is in the fiction. */
    holder?: string;
    spent: boolean;
    /**
     * Whom its truth has been revealed to: everyone, or the PCs it was revealed to. Absent until the GM reveals it.
     * A reveal to the holder is to the PC who held it at that moment, and to everyone if nobody did. It stays with
     * that PC whoever holds the Edge Point later.
     */
    revealedTo?: 'everyone' | string[];
    /** It is not what it seems: any kind but a good one. Players cannot tell until it is revealed to them. */
    poisoned: boolean;
    /**
     * The result to offer the GM once it is spent: a success for one that works, a critical failure for a cursed
     * one. Absent for a dud, which does nothing. Spending applies no result by itself.
     */
    suggests?: Degree;
}

/** A reminder effect: shown to the GM where it came up, never applied. */
export type Reminder = Extract<Effect, { kind: 'bonusNote' | 'encounterNote' }>;

/** One thing an event changed, as it happened: amounts are what was really applied, after caps and the floor. */
export type Change =
    | { kind: 'phase'; phase: Phase }
    | { kind: 'round'; round: number }
    | { kind: 'clock'; paused: boolean }
    | { kind: 'ap'; pool: ApPool; amount: number }
    | { kind: 'ip'; obstacle: string; amount: number; pc?: string }
    | { kind: 'offCard'; objective: string; amount: number }
    | { kind: 'flag'; flag: string; value: boolean }
    | { kind: 'pcMarked'; objective: string; pc: string; marked: boolean }
    | { kind: 'obstacleMarked'; obstacle: string; marked: boolean }
    | { kind: 'objectiveMarked'; objective: string; marked: boolean }
    | { kind: 'objectiveHidden'; objective: string; hidden: boolean }
    | { kind: 'obstacleOvercome'; obstacle: string }
    | { kind: 'objectiveComplete'; objective: string }
    | { kind: 'thresholdReached'; threshold: string }
    | { kind: 'edgePointGranted'; edgePoint: string }
    | { kind: 'edgePointHolder'; edgePoint: string; holder?: string }
    | { kind: 'edgePointSpent'; edgePoint: string }
    | { kind: 'edgePointRevealed'; edgePoint: string; to: 'everyone' }
    | { kind: 'edgePointRevealed'; edgePoint: string; to: 'holder'; pc: string }
    | { kind: 'extraDayTaken'; extraDay: string }
    | { kind: 'timerStarted'; timer: string }
    | { kind: 'timerFired'; timer: string }
    | { kind: 'timerCleared'; timer: string }
    | { kind: 'complicationTriggered'; complication: string; pc?: string }
    | { kind: 'complicationPc'; complication: string; pc: string }
    | { kind: 'complicationDismissed'; complication: string }
    /** `degree`: the degree a group-scored complication's rollers were judged to have. */
    | { kind: 'complicationResolved'; complication: string; degree?: Degree }
    | { kind: 'complicationIp'; complication: string; amount: number }
    | Reminder;

export interface LogEntry {
    event: LogEvent;
    /** The round the event happened in. */
    round: number;
    /** Empty for an undone event, an orphaned one, and one that changed nothing. */
    changes: Change[];
    /**
     * The event points at an id the design no longer has, so it had no effect, with two exceptions: a start still
     * starts the run without its start option, and the Edge Points an event recorded as granted are still held.
     */
    missing?: ElementReference;
    /**
     * The run gave the live event nothing to do, so it changed nothing: a second press of a button that acts once, an
     * event whose ground an undo took away, or a second event from one chat message.
     */
    declined?: true;
    /**
     * What stood against a result when it was recorded: the obstacle was locked or closed, the opportunity
     * unavailable, the activity's requirements unmet, a preparation limit used up, or the complication resolved was
     * not waiting (its trigger undone, or never triggered). It applied all the same.
     */
    recordedWhile?: RecordedWhile;
}

export type RecordedWhile = 'locked' | 'closed' | 'unavailable' | 'requirementsUnmet' | 'overLimit' | 'notWaiting';

/** A check the GM made up, as the log defines it now, with how often each degree has been rolled on it. */
export interface ImprovisedState {
    id: string;
    name: string;
    objective?: string;
    effects: ImprovisedEffects;
    removed: boolean;
    tally: Record<Degree, number>;
}

/** Everything about a run that is derived from its log. Never stored. */
export interface RunState {
    phase: Phase;
    /** Every objective that was not skipped is complete. Shown to the GM; it stops nothing. */
    succeeded: boolean;
    /**
     * The total has reached the failure threshold at some point, even if it has dropped since. It can hold together
     * with `succeeded`, and it stops nothing.
     */
    failed: boolean;
    started: boolean;
    startOption?: string;
    round: number;
    clock: ClockState;
    ap: ApState;
    awareness: AwarenessState;
    flags: Record<string, boolean>;
    /** By id. The design gives the order. */
    objectives: Record<string, ObjectiveState>;
    obstacles: Record<string, ObstacleState>;
    complications: Record<string, ComplicationState>;
    opportunities: Record<string, OpportunityState>;
    timers: Record<string, TimerState>;
    preparation: PreparationState;
    /** The Edge Points the party holds, in the order they were granted. */
    edgePoints: HeldEdgePoint[];
    /** The improvised checks in the order they were first defined, removed ones included. */
    improvised: ImprovisedState[];
    /** What waits for the GM, oldest first. Orphaned events are in `orphans`. */
    attention: AttentionItem[];
    /**
     * What already held when the run opened, before any event: conditions that completed something at once, the
     * first threshold reached, timers and complications it set off. No log entry can note these.
     */
    opening: Change[];
    /** Every event in replay order, undone ones included. */
    log: LogEntry[];
    /** The entries of `log` whose event is live and orphaned. */
    orphans: LogEntry[];
}
