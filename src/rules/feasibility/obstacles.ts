import { ipEarners, ipPerEarner as ipNeededOfEach } from '../obstacle-ip';
import type { Obstacle } from '../schema/obstacles';
import { type CheckCost, type EstimateContext, checkCost, withinNeed } from './cost';

export interface ObstacleEstimate extends CheckCost {
    obstacle: string;
    scope: Obstacle['scope'];
    /** Who earns the IP: the party once for a group obstacle, each PC for an individual one. */
    earners: number;
    ipPerEarner: number;
    /**
     * dc-guide.md section 4, "Checks needed": a group obstacle of N IP takes about N / IP-a-check checks, shared by
     * the party; an individual one takes that for every PC. Within 6 of the level DC a 1 IP obstacle comes out at
     * the guide's own figures for it (1.4 checks at the level DC, 1.25 at 2 below, 1.7 at 2 above).
     */
    checks: number;
}

export function obstacleEstimate(obstacle: Obstacle, context: EstimateContext): ObstacleEstimate {
    const partySize = context.party.members.length;
    const earners = ipEarners(obstacle, partySize);
    const ipPerEarner = ipNeededOfEach(obstacle, partySize);
    const cost = withinNeed(checkCost(obstacle.options, context), ipPerEarner);
    const checks = (earners * ipPerEarner) / cost.rates.ip;
    return { obstacle: obstacle.id, scope: obstacle.scope, ...cost, earners, ipPerEarner, checks };
}

/** All the IP an obstacle gives toward a pooled target once overcome: an individual one counts for each PC. */
export const ipOffered = ({ earners, ipPerEarner }: ObstacleEstimate): number => earners * ipPerEarner;
