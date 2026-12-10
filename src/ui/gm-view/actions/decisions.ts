// The decisions behind the GM view's buttons, kept pure so they can be tested: whom a result or an IP change is for,
// what a spent Edge Point's follow-up appends, and how many successes a group resolution counts.
import type { PartyMember } from '../../../rules/party';
import type { Degree } from '../../../rules/schema/common';
import type { Design } from '../../../rules/schema/design';
import { pickedMember } from '../models/input';

/**
 * Whom a result, an IP change or an owed option effect on an obstacle is for: nobody in particular on a group
 * obstacle (or anything else, such as a complication worked like one), the picked PC on an individual one, and not
 * allowed when none is picked there.
 */
export function pcForObstacle(
    design: Design | undefined,
    members: PartyMember[],
    picked: ReadonlyMap<string, string>,
    obstacle: string,
): { ok: boolean; pc?: string } {
    const individual = design?.obstacles.find(({ id }) => id === obstacle)?.scope === 'individual';
    if (!individual) return { ok: true };
    const pc = pickedMember(members, picked, obstacle);
    return pc === undefined ? { ok: false } : { ok: true, pc };
}

/** What a spent Edge Point's follow-up appends: a complication's resolution, or a result on what was picked. */
export type FollowUp =
    | { kind: 'resolution'; complication: string; degree: Degree; pc?: string }
    | { kind: 'result'; target: string; degree: Degree; pc?: string };

/**
 * The follow-up for a target the model drew as `kind:id:pc`: a complication that takes results like an obstacle
 * (`takesResultsLikeObstacle`) gets a result, any other complication a resolution, and an obstacle a result.
 */
export function followUpFor(
    takesResultsLikeObstacle: (complication: string) => boolean | undefined,
    target: string,
    degree: Degree,
): FollowUp {
    const [kind, id, picked] = target.split(':');
    const pc = picked || undefined;
    const asResolution = kind === 'complication' && takesResultsLikeObstacle(id) === false;
    return asResolution
        ? { kind: 'resolution', complication: id, degree, ...(pc && { pc }) }
        : { kind: 'result', target: id, degree, ...(pc && { pc }) };
}

/** The successes a group resolution counts: what the GM picked, never more than the rollers. */
export const clampedSuccesses = (picked: number | undefined, rollers: number): number => Math.min(picked ?? 0, rollers);
