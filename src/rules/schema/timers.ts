import { z } from 'zod';
import { idSchema, nameSchema, positiveCountSchema, textSchema } from './common';
import { effectsSchema } from './effects';

export const timerSchema = z.strictObject({
    id: idSchema,
    name: nameSchema,
    rounds: positiveCountSchema,
    gmText: textSchema,
    playerText: textSchema,
    /** Offered to the GM when the timer fires. */
    effects: effectsSchema,
    /** Starts the timer by itself the first time the threshold is reached. Without it, only an effect starts it. */
    startsWhen: z.strictObject({ threshold: idSchema }).optional(),
});
export type Timer = z.infer<typeof timerSchema>;
