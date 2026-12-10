import type { DesignInput } from '../schema/design';
import type { Allocate } from './ids';
import { checkDescriptions, checkOptions, joinText } from './checks';
import { type Notes, note } from './notes';
import { type SourceEvent, type SourceObstacle, inOrder } from './source';

type ObjectiveInput = NonNullable<DesignInput['objectives']>[number];
type ObstacleInput = NonNullable<DesignInput['obstacles']>[number];

/** The data model's initial IP for an obstacle, for an export that left it out. */
const SOURCE_DEFAULT_OBSTACLE_IP = 2;

/** The IP an obstacle needs, as the source gives it. */
export const obstacleIp = (source: SourceObstacle): number =>
    Math.max(source.infiltrationPoints?.max ?? SOURCE_DEFAULT_OBSTACLE_IP, 0);

function obstacleOf(source: SourceObstacle, id: string, notes: Notes): ObstacleInput {
    if (source.hidden) notes.push(note('obstacleHidden', id, {}));
    return {
        id,
        name: source.name || id,
        scope: source.individual ? 'individual' : 'group',
        ip: obstacleIp(source),
        art: source.img,
        gmText: joinText(source.description, ...checkDescriptions(source.skillChecks)),
        options: checkOptions(source.skillChecks, id, notes),
    };
}

/**
 * Objectives with their obstacles, in the module's order. The module has no rule for completing an objective: it
 * totals IP, counting an individual obstacle at the IP of the PC furthest behind on it (`totalInfiltrationPoints`), so
 * an individual obstacle has given all it can once every PC has overcome it. `allObstacles` completes the objective
 * at that same point, the core rule, and leaves partial progress to each obstacle.
 */
export function objectivesOf(event: SourceEvent, allocate: Allocate, notes: Notes) {
    const objectives: ObjectiveInput[] = [];
    const obstacles: ObstacleInput[] = [];
    for (const source of inOrder(event.objectives)) {
        const id = allocate(source.id);
        const own = inOrder(source.obstacles).map((obstacle) => obstacleOf(obstacle, allocate(obstacle.id), notes));
        obstacles.push(...own);
        objectives.push({
            id,
            name: source.name || id,
            hidden: source.hidden,
            obstacles: own.map((obstacle) => obstacle.id),
        });
    }
    if (objectives.length > 0) {
        const ids = objectives.map((objective) => objective.id);
        notes.push(note('objectivesCompleteWhenAllOvercome', undefined, { objectives: ids }));
    }
    return { objectives, obstacles };
}
