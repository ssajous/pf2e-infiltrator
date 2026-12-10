import { z } from 'zod';
import { DEFINITIONS } from './definitions';
import { kindUnion } from '../kinds';
import { flagValueShape, pointerTo, requiredTextSchema } from './common';
import { edgePointSchema } from './edge-points';
import { fieldMeta } from './field-meta';

/** The two Awareness Point pools. Players may be shown the visible one; bands follow the two together. */
export const apPoolSchema = z.enum(['visible', 'hidden']).register(fieldMeta, { choiceLabels: 'GmView.Pool' });
export type ApPool = z.infer<typeof apPoolSchema>;

const effectKinds = {
    /** A negative amount reduces the pool and respects the floor. */
    ap: { amount: z.int(), pool: apPoolSchema.default('visible') },
    jumpToNextBand: {},
    jumpToBand: { band: pointerTo('band') },
    ip: { obstacle: pointerTo('obstacle'), amount: z.int() },
    /** An Edge Point from the library, by id, or one written out in place. */
    grantEdgePoint: { edgePoint: z.union([pointerTo('edgePoint'), edgePointSchema]) },
    startTimer: { timer: pointerTo('timer') },
    triggerComplication: { complication: pointerTo('complication') },
    setFlag: flagValueShape,
    /** A reminder of a bonus or penalty. Shown, never applied. */
    bonusNote: { text: requiredTextSchema },
    /** A reminder that an encounter starts. Shown, never applied. */
    encounterNote: { text: requiredTextSchema },
};

const effectSchema = kindUnion(effectKinds).meta({ id: DEFINITIONS.effect });
export type Effect = z.infer<typeof effectSchema>;

export const effectsSchema = z.array(effectSchema).default([]);
