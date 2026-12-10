import { z } from 'zod';
import { awaitedThreshold, longTextSchema, nameSchema, ownIdSchema, positiveCountSchema, textSchema } from './common';
import { effectsSchema } from './effects';

export const timerSchema = z.strictObject({
    id: ownIdSchema('timer'),
    name: nameSchema,
    rounds: positiveCountSchema,
    gmText: longTextSchema,
    /** A line the players' status strip shows beside the rounds left. */
    playerText: textSchema,
    /** Offered to the GM when the timer fires. */
    effects: effectsSchema,
    /** Starts the timer by itself the first time the threshold is reached. Without it, only an effect starts it. */
    startsWhen: z.strictObject({ threshold: awaitedThreshold() }).optional(),
});
export type Timer = z.infer<typeof timerSchema>;
