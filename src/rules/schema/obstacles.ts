import { z } from 'zod';
import { checkOptionSchema, resultsSchema } from './checks';
import { idSchema, nameSchema, scaledNumberSchema, textSchema } from './common';
import { conditionSchema, requirementsSchema } from './conditions';
import { effectsSchema } from './effects';

export const obstacleSchema = z.strictObject({
    id: idSchema,
    name: nameSchema,
    /** `individual`: each PC earns the IP alone. `group`: the party pools it. */
    scope: z.enum(['group', 'individual']),
    ip: scaledNumberSchema,
    gmText: textSchema,
    playerText: textSchema,
    art: textSchema,
    sizeNote: textSchema,
    twists: textSchema,
    /** Shown to the GM when the obstacle is overcome. */
    payoff: textSchema,
    /** While its condition is false the obstacle is locked. */
    requirements: requirementsSchema,
    closedWhen: conditionSchema.optional(),
    /** Overcomes the obstacle outright when the condition holds, and applies the effects. */
    autoComplete: z.strictObject({ when: conditionSchema, effects: effectsSchema }).optional(),
    options: z.array(checkOptionSchema),
    /** Effects on top of the core result for a degree. */
    results: resultsSchema,
});
export type Obstacle = z.infer<typeof obstacleSchema>;
