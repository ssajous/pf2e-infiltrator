import { z } from 'zod';
import { checkOptionSchema, preparationResultsSchema } from './checks';
import {
    countSchema,
    longTextSchema,
    nameSchema,
    ownIdSchema,
    positiveCountSchema,
    slugSchema,
    textSchema,
} from './common';
import { requirementsSchema } from './conditions';
import { effectsSchema } from './effects';

/** A day of preparation beyond the first, and what taking it costs. */
const extraDaySchema = z.strictObject({
    id: ownIdSchema('extraDay'),
    gmText: longTextSchema,
    playerText: longTextSchema,
    effects: effectsSchema,
});

const activitySchema = z.strictObject({
    id: ownIdSchema('activity'),
    name: nameSchema,
    /** The Foundry UUID of the compendium entry that holds the rules text, which is linked and never copied. */
    uuid: z.string().min(1).optional(),
    /** pf2e trait slugs. `rollsSecret` says what the `secret` trait does to the activity's rolls. */
    traits: z.array(slugSchema).default([]),
    /** Left off the players' Preparation card. */
    hidden: z.boolean().default(false),
    cost: textSchema,
    requirements: requirementsSchema,
    options: z.array(checkOptionSchema).default([]),
    maxAttempts: positiveCountSchema.optional(),
    results: preparationResultsSchema,
});
export type Activity = z.infer<typeof activitySchema>;

export const preparationSchema = z.strictObject({
    /** How many activities each PC and the whole party may attempt. Left out, there is no limit. */
    limits: z.strictObject({ perPc: countSchema.optional(), perParty: countSchema.optional() }).prefault({}),
    extraDays: z.array(extraDaySchema).default([]),
    activities: z.array(activitySchema).default([]),
});
