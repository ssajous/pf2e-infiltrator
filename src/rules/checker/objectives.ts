import { resolveScaled } from '../scaled';
import type { Design } from '../schema/design';
import type { Obstacle } from '../schema/obstacles';
import { type DesignWarning, warning } from './warnings';

function ipOffered(obstacle: Obstacle, partySize: number): number {
    const ip = resolveScaled(obstacle.ip, partySize);
    return obstacle.scope === 'individual' ? ip * partySize : ip;
}

/** Required obstacles that have a `closedWhen`: closing one before it is overcome leaves its objective out of reach. */
export function requiredObstacleWarnings(design: Design): DesignWarning[] {
    const canClose = new Set(design.obstacles.filter(({ closedWhen }) => closedWhen !== undefined).map(({ id }) => id));
    return design.objectives.flatMap(({ id, completion }) => {
        if (completion.kind !== 'ipTarget') return [];
        return completion.required
            .filter((obstacle) => canClose.has(obstacle))
            .map((obstacle) => warning('requiredObstacleCanClose', id, { obstacle }));
    });
}

/** Objectives whose obstacles offer less IP than the target asks of a party of `partySize`. */
export function ipTargetWarnings(design: Design, partySize: number): DesignWarning[] {
    return design.objectives.flatMap((objective) => {
        if (objective.completion.kind !== 'ipTarget') return [];
        const target = resolveScaled(objective.completion.target, partySize);
        const available = design.obstacles
            .filter((obstacle) => objective.obstacles.includes(obstacle.id))
            .reduce((total, obstacle) => total + ipOffered(obstacle, partySize), 0);
        return available < target
            ? [warning('ipTargetUnreachable', objective.id, { target, available, partySize })]
            : [];
    });
}
