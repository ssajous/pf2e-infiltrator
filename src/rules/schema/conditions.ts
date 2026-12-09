import { z } from 'zod';
import { kindUnion } from '../kinds';
import { countSchema, flagValueShape, idSchema, textSchema } from './common';

/** The conditions that state one fact about the run. `evaluateCondition` gives each its meaning. */
const factConditionKinds = {
    flag: flagValueShape,
    obstacleOvercome: { obstacle: idSchema },
    objectiveComplete: { objective: idSchema },
    successOnObstacle: { obstacle: idSchema },
    /** `element` is whatever owns the option: an obstacle, a complication, an opportunity or an activity. */
    successOnOption: { element: idSchema, option: idSchema },
    apAtLeast: { ap: countSchema },
    apBelow: { ap: countSchema },
    bandReached: { band: idSchema },
    thresholdReached: { threshold: idSchema },
    activitySucceeded: { activity: idSchema },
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
    .meta({ id: 'Condition' });
export type Condition = z.infer<typeof conditionSchema>;

/** What must be true before an element can be attempted: text for people, and a condition the module can check. */
export const requirementsSchema = z
    .strictObject({ text: textSchema, condition: conditionSchema.optional() })
    .prefault({});
