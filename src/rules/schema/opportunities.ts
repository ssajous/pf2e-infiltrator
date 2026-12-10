import { z } from 'zod';
import { sideEventShape } from './checks';
import { ownIdSchema } from './common';
import { requirementsSchema } from './conditions';
import { fieldMeta } from './field-meta';

export const opportunitySchema = z.strictObject({
    id: ownIdSchema('opportunity'),
    ...sideEventShape,
    /** How often it can be attempted. `oncePerFight` comes back after each Awareness reason marked as a fight. */
    availability: z
        .enum(['once', 'repeatable', 'untilSuccess', 'oncePerFight'])
        .register(fieldMeta, { choiceLabels: 'GmView.Availability' })
        .default('once'),
    requirements: requirementsSchema,
});
export type Opportunity = z.infer<typeof opportunitySchema>;
