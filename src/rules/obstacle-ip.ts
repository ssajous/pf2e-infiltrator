import { resolveScaled } from './scaled';
import type { Complication } from './schema/complications';
import type { Obstacle } from './schema/obstacles';

/** Who earns an obstacle's IP: the party as one for a group obstacle, each PC alone for an individual one. */
export const ipEarners = ({ scope }: Pick<Obstacle, 'scope'>, partySize: number): number =>
    scope === 'individual' ? partySize : 1;

/** The IP an obstacle needs of each earner, for a party of this size. */
export const ipPerEarner = ({ ip }: Pick<Obstacle, 'ip'>, partySize: number): number => resolveScaled(ip, partySize);

/** All the IP an obstacle gives toward a pooled target once overcome: an individual one counts for each PC. */
export const ipOffered = (obstacle: Pick<Obstacle, 'scope' | 'ip'>, partySize: number): number =>
    ipEarners(obstacle, partySize) * ipPerEarner(obstacle, partySize);

/** The IP a complication needs before it is resolved, for a party of this size. None when it is not worked on. */
export const complicationIpNeeded = ({ ip }: Pick<Complication, 'ip'>, partySize: number): number | undefined =>
    ip === undefined ? undefined : resolveScaled(ip, partySize);
