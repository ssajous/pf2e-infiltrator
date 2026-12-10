import { z } from 'zod';
import { kindUnion } from '../kinds';
import { longTextSchema, nameSchema, ownIdSchema, pointerTo, positiveCountSchema, scaledNumberSchema } from './common';
import { conditionSchema } from './conditions';
import { fieldMeta } from './field-meta';

/** What completes an objective. */
const completionKinds = {
    /** Every obstacle is overcome, the core rule (GM Core pg. 196 to 199, https://2e.aonprd.com/Rules.aspx?ID=3061). */
    allObstacles: {},
    /** IP earned across the obstacles, plus off-card progress, reaches the target and every `required` is overcome. */
    ipTarget: { target: scaledNumberSchema, required: z.array(pointerTo('obstacle')).default([]) },
    pickN: { count: positiveCountSchema },
    /** Each PC has overcome any one of the objective's individual obstacles. */
    eachPcAnyOne: {},
};
const completionSchema = kindUnion(completionKinds);
export type Completion = z.infer<typeof completionSchema>;

export const objectiveSchema = z.strictObject({
    id: ownIdSchema('objective'),
    name: nameSchema,
    gmText: longTextSchema,
    playerText: longTextSchema,
    hidden: z.boolean().default(false),
    /** `strict` locks each obstacle until the one before it is overcome. */
    order: z.enum(['any', 'strict']).default('any'),
    /** The obstacles of the objective, which the editor lists under it. */
    obstacles: z.array(pointerTo('obstacle')).register(fieldMeta, { groups: true }),
    completion: completionSchema.prefault({ kind: 'allObstacles' }).register(fieldMeta, { starts: 'reachableTarget' }),
    autoComplete: conditionSchema.optional().register(fieldMeta, { starts: 'neverHolds' }),
});
export type Objective = z.infer<typeof objectiveSchema>;
