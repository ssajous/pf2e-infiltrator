import type { GmViewInput } from './input';
import { activeTimers, attentionModel } from './attention';
import { edgePointsModel } from './edge-points';

/** One stop of the right column's jump bar: the section's class, its label key, and how many items it holds. */
export interface JumpStop {
    section: string;
    label: string;
    count?: number;
}

/**
 * A slim bar at the top of the right column that brings each section into view, so that the Edge Points and the log
 * stay one click away however many complications wait. It moves nothing out of sight: every section stays open.
 */
export function jumpBarModel(input: GmViewInput): JumpStop[] {
    const timers = activeTimers(input).length;
    return [
        { section: 'gm-attention', label: 'attention', count: attentionModel(input).length },
        ...(timers > 0 ? [{ section: 'gm-timers', label: 'timers', count: timers }] : []),
        { section: 'gm-edge-points', label: 'edgePoints', count: edgePointsModel(input).length },
        { section: 'gm-has-acted', label: 'hasActed' },
        { section: 'gm-log', label: 'log' },
    ];
}
