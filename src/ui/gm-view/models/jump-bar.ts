/** One stop of the right column's jump bar: the section's class, its label key, and how many items it holds. */
interface JumpStop {
    section: string;
    label: string;
    count?: number;
}

/**
 * A slim bar at the top of the right column that brings each section into view, so that the Edge Points and the log
 * stay one click away however many complications wait. It moves nothing out of sight: every section stays open.
 */
export function jumpBarModel({
    attention,
    timers,
    edgePoints,
    improvised,
}: Record<'attention' | 'timers' | 'edgePoints' | 'improvised', number>): JumpStop[] {
    return [
        { section: 'gm-attention', label: 'attention', count: attention },
        ...(timers > 0 ? [{ section: 'gm-timers', label: 'timers', count: timers }] : []),
        { section: 'gm-edge-points', label: 'edgePoints', count: edgePoints },
        { section: 'gm-improvised', label: 'improvised', count: improvised },
        { section: 'gm-has-acted', label: 'hasActed' },
        { section: 'gm-log', label: 'log' },
    ];
}
