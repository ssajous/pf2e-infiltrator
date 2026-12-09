import { z } from 'zod';
import { kindUnion } from '../kinds';
import { idSchema, nameSchema, positiveCountSchema, scaledNumberSchema, textSchema } from './common';
import { conditionSchema } from './conditions';

/** What completes an objective. */
const completionKinds = {
    /** Every obstacle is overcome, the core rule (GM Core pg. 196 to 199, https://2e.aonprd.com/Rules.aspx?ID=3061). */
    allObstacles: {},
    /** IP earned across the obstacles, plus off-card progress, reaches the target and every `required` is overcome. */
    ipTarget: { target: scaledNumberSchema, required: z.array(idSchema).default([]) },
    pickN: { count: positiveCountSchema },
    /** Each PC has overcome any one of the objective's individual obstacles. */
    eachPcAnyOne: {},
};
const completionSchema = kindUnion(completionKinds);
export type Completion = z.infer<typeof completionSchema>;

export const objectiveSchema = z.strictObject({
    id: idSchema,
    name: nameSchema,
    gmText: textSchema,
    playerText: textSchema,
    hidden: z.boolean().default(false),
    /** `strict` locks each obstacle until the one before it is overcome. */
    order: z.enum(['any', 'strict']).default('any'),
    obstacles: z.array(idSchema),
    completion: completionSchema.prefault({ kind: 'allObstacles' }),
    autoComplete: conditionSchema.optional(),
});
export type Objective = z.infer<typeof objectiveSchema>;
