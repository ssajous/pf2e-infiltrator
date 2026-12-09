import { z } from 'zod';
import { kindUnion } from '../kinds';
import { flagValueShape, idSchema, requiredTextSchema } from './common';
import { edgePointSchema } from './edge-points';

const effectKinds = {
    /** A negative amount reduces the pool and respects the floor. */
    ap: { amount: z.int(), pool: z.enum(['visible', 'hidden']).default('visible') },
    jumpToNextBand: {},
    jumpToBand: { band: idSchema },
    ip: { obstacle: idSchema, amount: z.int() },
    /** An Edge Point from the library, by id, or one written out in place. */
    grantEdgePoint: { edgePoint: z.union([idSchema, edgePointSchema]) },
    startTimer: { timer: idSchema },
    triggerComplication: { complication: idSchema },
    setFlag: flagValueShape,
    /** A reminder of a bonus or penalty. Shown, never applied. */
    bonusNote: { text: requiredTextSchema },
    /** A reminder that an encounter starts. Shown, never applied. */
    encounterNote: { text: requiredTextSchema },
};

export const effectSchema = kindUnion(effectKinds).meta({ id: 'Effect' });
export type Effect = z.infer<typeof effectSchema>;

export const effectsSchema = z.array(effectSchema).default([]);
