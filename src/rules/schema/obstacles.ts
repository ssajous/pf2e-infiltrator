import { z } from 'zod';
import { checkOptionSchema, resultsSchema } from './checks';
import {
    imagePathSchema,
    longTextSchema,
    nameSchema,
    ownIdSchema,
    richTextSchema,
    scaledNumberSchema,
    textSchema,
} from './common';
import { conditionSchema, requirementsSchema } from './conditions';
import { effectsSchema } from './effects';
import { fieldMeta } from './field-meta';

export const obstacleSchema = z.strictObject({
    id: ownIdSchema('obstacle'),
    name: nameSchema,
    /** `individual`: each PC earns the IP alone. `group`: the party pools it. */
    scope: z.enum(['group', 'individual']),
    ip: scaledNumberSchema,
    gmText: longTextSchema,
    playerText: longTextSchema,
    art: imagePathSchema,
    sizeNote: textSchema,
    twists: richTextSchema,
    /** Shown to the GM when the obstacle is overcome. */
    payoff: longTextSchema,
    /** While its condition is false the obstacle is locked. */
    requirements: requirementsSchema,
    closedWhen: conditionSchema.optional().register(fieldMeta, { starts: 'neverHolds' }),
    /** Overcomes the obstacle outright when the condition holds, and applies the effects. */
    autoComplete: z
        .strictObject({ when: conditionSchema, effects: effectsSchema })
        .register(fieldMeta, { starts: 'neverCompletes' })
        .optional(),
    options: z.array(checkOptionSchema),
    /** Effects on top of the core result for a degree. */
    results: resultsSchema,
});
export type Obstacle = z.infer<typeof obstacleSchema>;
