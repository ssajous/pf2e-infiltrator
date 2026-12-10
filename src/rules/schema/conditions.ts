import { z } from 'zod';
import { DEFINITIONS } from './definitions';
import { kindUnion } from '../kinds';
import { countSchema, flagValueShape, longTextSchema, optionOf, pointerTo } from './common';
import { CHECKED_KINDS } from './field-meta';

/** The conditions that state one fact about the run. `evaluateCondition` gives each its meaning. */
const factConditionKinds = {
    flag: flagValueShape,
    obstacleOvercome: { obstacle: pointerTo('obstacle') },
    objectiveComplete: { objective: pointerTo('objective') },
    successOnObstacle: { obstacle: pointerTo('obstacle') },
    /** `element` is whatever owns the option: an obstacle, a complication, an opportunity or an activity. */
    successOnOption: { element: pointerTo(...CHECKED_KINDS), option: optionOf('element') },
    apAtLeast: { ap: countSchema },
    apBelow: { ap: countSchema },
    bandReached: { band: pointerTo('band') },
    thresholdReached: { threshold: pointerTo('threshold') },
    activitySucceeded: { activity: pointerTo('activity') },
    roundAtLeast: { round: countSchema },
    unspentEdgePoints: { equals: countSchema },
};

// The three combinators refer back to the whole union. They stay outside the registry because TypeScript can only
// infer a recursive schema through getters written directly on the object.
const allSchema = z.strictObject({
    kind: z.literal('all'),
    get conditions() {
        return z.array(conditionSchema);
    },
});
const anySchema = z.strictObject({
    kind: z.literal('any'),
    get conditions() {
        return z.array(conditionSchema);
    },
});
const notSchema = z.strictObject({
    kind: z.literal('not'),
    get condition() {
        return conditionSchema;
    },
});

export const conditionSchema = z
    .discriminatedUnion('kind', [allSchema, anySchema, notSchema, ...kindUnion(factConditionKinds).options])
    .meta({ id: DEFINITIONS.condition });
export type Condition = z.infer<typeof conditionSchema>;

/** What must be true before an element can be attempted: text for people, and a condition the module can check. */
export const requirementsSchema = z
    .strictObject({ text: longTextSchema, condition: conditionSchema.optional() })
    .prefault({});
