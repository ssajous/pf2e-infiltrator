import type { Degree } from './schema/common';

/**
 * What a check to overcome an obstacle earns by degree: Infiltration Points on a success, Awareness Points on a
 * failure (GM Core pg. 196 to 199, Infiltration, https://2e.aonprd.com/Rules.aspx?ID=3059).
 */
export const CORE_RESULTS: Record<Degree, { ip: number; ap: number }> = {
    criticalSuccess: { ip: 2, ap: 0 },
    success: { ip: 1, ap: 0 },
    failure: { ip: 0, ap: 1 },
    criticalFailure: { ip: 0, ap: 2 },
};

/**
 * What a result on a complication earns by itself. A complication with IP is worked on like an obstacle, so a check
 * on it brings the core result. One without IP has no core result, and brings only what its design gives.
 */
export const coreResultOnComplication = (hasIp: boolean, degree: Degree): { ip: number; ap: number } | undefined =>
    hasIp ? CORE_RESULTS[degree] : undefined;

export function isSuccess(degree: Degree): boolean {
    return degree === 'success' || degree === 'criticalSuccess';
}
