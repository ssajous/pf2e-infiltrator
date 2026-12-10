import { z } from 'zod';
import { kindUnionWith } from '../kinds';
import { countSchema, degreeSchema, foundryIdSchema, idSchema, nameSchema, positiveCountSchema } from './common';
import { edgePointSchema } from './edge-points';
import { apPoolSchema } from './effects';
import { improvisedEffectsSchema } from './improvised';

/**
 * An event's id is letters and digits only, which is what Foundry's `randomID` gives (common/utils/helpers.mjs,
 * Foundry 14.371). The id is also the event's key in the stored log, where Foundry reads a dot in a key as a path
 * into nested objects (`expandObjectInPlace`, same file), and it is the stem of the ids of the Edge Points the event
 * grants, which a hyphen sets apart.
 */
export const eventIdSchema = z.string().regex(/^[A-Za-z0-9]+$/);

const eventStampShape = {
    id: eventIdSchema,
    /** The event's place in the log. Events replay in rising order, and an append takes the next number. */
    seq: countSchema,
    /** When it was appended, in milliseconds since the Unix epoch. */
    time: countSchema,
    user: foundryIdSchema,
};
/** What the Foundry layer supplies when it appends an event. */
export type EventStamp = z.infer<z.ZodObject<typeof eventStampShape>>;

/** The id a run gives an Edge Point it holds. */
const heldEdgePointSchema = z.string().min(1);

/**
 * The grant effect that gave an Edge Point: the element whose effects they are, which of that element's effect
 * lists, and which of the grants in that list, counted from 0.
 */
const grantOriginSchema = z.strictObject({ element: idSchema, list: z.string().min(1), grant: countSchema });
export type GrantOrigin = z.infer<typeof grantOriginSchema>;

/**
 * An Edge Point as an event's effects granted it: the id it is held under, all of it, where it was copied from, and
 * the grant effect that gave it.
 */
const grantedEdgePointSchema = z.strictObject({
    id: heldEdgePointSchema,
    edgePoint: edgePointSchema,
    libraryId: idSchema.optional(),
    origin: grantOriginSchema,
});

// The round an event happened in is not stored: the reducer derives it from the End round events before it.
const sharedShape = {
    ...eventStampShape,
    /** An undone event stays in the log and has no effect. */
    undone: z.boolean().default(false),
    /**
     * The Edge Points the effects of this event granted, recorded when the event was built (`withGrantSnapshot`). A
     * held Edge Point must not change when the design is imported again, nor go because its grant effect was edited
     * or removed, so replay grants these and not what the design's effects say now: each when the grant effect that
     * gave it fires, or after the event when the design no longer has that grant effect. Left out, the event grants
     * what the design's effects say. Spec section 7 says when a re-import still loses one.
     */
    granted: z.array(grantedEdgePointSchema).optional(),
};

/** What a timer is doing: nothing, counting rounds, or waiting for the GM after its last round. */
const TIMER_STATUSES = ['idle', 'running', 'fired'] as const;

/** A run prepares, then infiltrates: the start of the infiltration moves it on, and undoing the start moves it back. */
export type Phase = 'preparation' | 'infiltration';

/** A check someone rolled: the degree, and the option and the PC when they are known. */
const rollShape = {
    option: idSchema.optional(),
    pc: foundryIdSchema.optional(),
    /** The chat message the result was applied from, so that the message can tell it has been applied. */
    message: foundryIdSchema.optional(),
};

const marked = z.boolean().default(true);

const eventKinds = {
    /** The infiltration begins, with the start option the GM chose if the design offers any. */
    start: { startOption: idSchema.optional() },
    /** A result on an obstacle, or on a complication that has IP. `source` is where the GM applied it from. */
    result: {
        target: idSchema,
        degree: degreeSchema,
        ...rollShape,
        source: z.enum(['button', 'chat']).default('button'),
    },
    /**
     * The GM's manual changes. The floor does not hold them back. Counts stop at 0, and IP also stops at what is
     * needed. `adjustIp` names an obstacle, or a complication that has IP.
     */
    adjustIp: { obstacle: idSchema, amount: z.int(), pc: foundryIdSchema.optional() },
    adjustAp: { pool: apPoolSchema, amount: z.int() },
    adjustProgress: { objective: idSchema, amount: z.int() },
    markPcDone: { objective: idSchema, pc: foundryIdSchema, marked },
    markObstacleOvercome: { obstacle: idSchema, marked },
    markObjectiveComplete: { objective: idSchema, marked },
    endRound: {},
    clockPause: { paused: z.boolean() },
    apReason: { reason: idSchema },
    /**
     * The GM jumps to a band. The band is always named, so that the jump lands where its button said it would
     * whatever is undone before it.
     */
    jump: { band: idSchema },
    flagChange: { flag: idSchema, value: z.boolean() },
    /** The GM hides an objective's heading from the cards, or shows it again. The design gives the starting value. */
    objectiveHidden: { objective: idSchema, hidden: z.boolean() },
    /**
     * Applies the `onSuccess` effects of one option of an obstacle on their own, for a success whose result did not
     * name the option. `pc` is the PC whose success it was, who receives IP the effects give on an individual
     * obstacle.
     */
    applyOptionEffect: { target: idSchema, option: idSchema, pc: foundryIdSchema.optional() },
    /**
     * The whole Edge Point is stored, so a held one never changes when the design is imported again. `libraryId` only
     * records where it came from.
     */
    edgePointGrant: { edgePoint: edgePointSchema, libraryId: idSchema.optional(), holder: foundryIdSchema.optional() },
    /** Sets the PC who holds an Edge Point, or with no holder gives it back to the party as a whole. */
    edgePointHolder: { edgePoint: heldEdgePointSchema, holder: foundryIdSchema.optional() },
    /** Marks an Edge Point used. What the spend really does is the GM's next click, which the state suggests. */
    edgePointSpend: { edgePoint: heldEdgePointSchema },
    edgePointReveal: { edgePoint: heldEdgePointSchema, to: z.enum(['everyone', 'holder']) },
    /** The GM triggers a complication by hand. `pc` is the PC it falls on, when it falls on one. */
    complicationTriggered: { complication: idSchema, pc: foundryIdSchema.optional() },
    /**
     * The GM names the PC a waiting complication falls on. It is its own event, and does nothing to a complication
     * that is not waiting, so that undoing what triggered the complication cannot turn the naming into a trigger.
     */
    complicationPc: { complication: idSchema, pc: foundryIdSchema },
    /**
     * Takes a waiting complication away. `triggeredBy` is the event that triggered it as the GM saw it waiting, or
     * null for one that was triggered as the run opened. The dismissal clears only that one, and not a trigger that
     * an undo has put in its place.
     */
    complicationDismissed: {
        complication: idSchema,
        /** Whether it waited when the GM dismissed it. A dismissal of one that did not wait dismisses nothing. */
        was: z.enum(['waiting', 'idle']),
        triggeredBy: eventIdSchema.nullable(),
    },
    /** Without a degree it applies the automatic result of a complication that has no check. */
    complicationResolved: { complication: idSchema, degree: degreeSchema.optional(), ...rollShape },
    /** Every PC rolled and the party is judged as one: `successes` of the `rollers` succeeded. */
    complicationGroupResolved: { complication: idSchema, successes: countSchema, rollers: positiveCountSchema },
    /** Without a degree it applies the automatic result of an opportunity that has no check. */
    opportunityResult: { opportunity: idSchema, degree: degreeSchema.optional(), ...rollShape },
    preparationResult: { activity: idSchema, degree: degreeSchema, ...rollShape },
    /** The party takes one of the design's extra days of preparation, with what it costs. */
    extraDay: { extraDay: idSchema },
    /** The GM starts a timer by hand. */
    timerStart: { timer: idSchema },
    /**
     * The GM applies the effects of a timer that has fired, which also clears it. `startedBy` is the event that
     * started the timer as the GM saw it, or null for one that started as the run opened: the effects apply only to
     * that firing, and not to a later one that an undo has put in its place.
     */
    timerEffectsApplied: {
        timer: idSchema,
        /** What the timer was doing when the GM pressed Apply. Only an Apply on a `fired` timer applies anything. */
        was: z.enum(TIMER_STATUSES),
        startedBy: eventIdSchema.nullable(),
    },
    /**
     * Ends a timer as the GM saw it: one that had `fired` and waited, or one still `running` that the GM stops on
     * purpose. `startedBy` is the event that started it, or null for one that started as the run opened. It only does
     * on replay what it did then, to the timer it did it to: an undo cannot turn a dismissal of a fired timer into the
     * stopping of a running one, nor let it clear a later start of the same timer. A dismissal of an `idle` timer
     * dismissed nothing, and never does anything.
     */
    timerDismissed: { timer: idSchema, was: z.enum(TIMER_STATUSES), startedBy: eventIdSchema.nullable() },
    /**
     * A check the GM makes up at the table, or the same check defined again: an id the log gives it, which is not a
     * design id. Results already rolled keep what the definition gave when they were rolled. `objective` is where the
     * IP of its results go, as off-card progress; without one the check only keeps a tally.
     */
    improvisedCheck: {
        check: foundryIdSchema,
        name: nameSchema,
        objective: idSchema.optional(),
        effects: improvisedEffectsSchema,
    },
    improvisedResult: { check: foundryIdSchema, degree: degreeSchema, pc: foundryIdSchema.optional() },
    /** Retires an improvised check. Results already rolled stand, and later ones are declined. */
    improvisedCheckRemoved: { check: foundryIdSchema },
};

// No more PCs can succeed than rolled. A field of one kind cannot be checked against another in the registry, so
// this one check sits on the union.
export const eventSchema = kindUnionWith(sharedShape, eventKinds).check((context) => {
    const event = context.value;
    if (event.kind !== 'complicationGroupResolved' || event.successes <= event.rollers) return;
    context.issues.push({
        code: 'too_big',
        origin: 'number',
        maximum: event.rollers,
        inclusive: true,
        input: event.successes,
        path: ['successes'],
    });
});
export type LogEvent = z.infer<typeof eventSchema>;
export type EventKind = LogEvent['kind'];
export type EventOf<Kind extends EventKind> = Extract<LogEvent, { kind: Kind }>;
