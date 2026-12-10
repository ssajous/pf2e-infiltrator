import { z } from 'zod';
import { CORE_RESULTS } from '../core-results';
import { countSchema } from './common';

const resultEffectSchema = z.strictObject({ ip: countSchema, ap: countSchema });

/** What an improvised check earns by degree. The core result of an obstacle check is the starting point. */
export const improvisedEffectsSchema = z
    .strictObject({
        criticalSuccess: resultEffectSchema,
        success: resultEffectSchema,
        failure: resultEffectSchema,
        criticalFailure: resultEffectSchema,
    })
    .default(() => structuredClone(CORE_RESULTS));
export type ImprovisedEffects = z.infer<typeof improvisedEffectsSchema>;
