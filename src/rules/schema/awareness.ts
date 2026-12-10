import { z } from 'zod';
import {
    countSchema,
    longTextSchema,
    markingCountSchema,
    nameSchema,
    outcomeTextSchema,
    ownIdSchema,
    positiveCountSchema,
    textSchema,
} from './common';
import { effectsSchema } from './effects';

const thresholdSchema = z.strictObject({
    id: ownIdSchema('threshold'),
    /** The total Awareness Points where it starts. */
    from: markingCountSchema,
    gmText: longTextSchema,
    /** The whole increase from here on, not an addition to the one before. Left out, the one before carries over. */
    dcIncrease: countSchema.optional(),
});

/** A named alert level: what players are told, what a jump aims at and what the floor holds. */
const bandSchema = z.strictObject({
    id: ownIdSchema('band'),
    name: nameSchema,
    gmText: longTextSchema,
    /** A short line in the fiction, which the players' status strip shows in place of the number. */
    playerText: textSchema,
    /** Shown to the GM when the infiltration is completed while in this band. */
    successText: longTextSchema,
    /** In rising order. The band starts at the first. */
    thresholds: z.array(thresholdSchema),
});

/** A fixed one-click Awareness Point event. `fight` marks the ones opportunities can key on. */
const reasonSchema = z.strictObject({
    id: ownIdSchema('reason'),
    label: nameSchema,
    effects: effectsSchema,
    fight: z.boolean().default(false),
});

export const awarenessSchema = z.strictObject({
    bands: z.array(bandSchema).default([]),
    failAt: positiveCountSchema,
    failure: outcomeTextSchema.prefault({}),
    /** The core rule raises obstacle DCs (GM Core pg. 196 to 199, https://2e.aonprd.com/Rules.aspx?ID=3066). */
    dcIncreaseAppliesTo: z.enum(['obstacles', 'obstaclesAndComplications']).default('obstacles'),
    /** `highestBandReached`: effects cannot reduce the total below the start of the highest band reached. */
    floor: z.enum(['none', 'highestBandReached']).default('none'),
    jump: z
        .strictObject({ offered: z.boolean().default(true), oncePerEncounter: z.boolean().default(false) })
        .prefault({}),
    reasons: z.array(reasonSchema).default([]),
});
export type Awareness = z.infer<typeof awarenessSchema>;
