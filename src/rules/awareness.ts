import type { Awareness } from './schema/awareness';

/** A threshold as the Awareness track sees it: flat, with its band and the DC increase in force from it. */
export interface TrackThreshold {
    id: string;
    band: string;
    from: number;
    dcIncrease: number;
}

/** Every threshold in authored order. A threshold without a DC increase of its own carries the one before it. */
export function thresholdTrack(awareness: Awareness): TrackThreshold[] {
    const track: TrackThreshold[] = [];
    for (const band of awareness.bands) {
        for (const { id, from, dcIncrease } of band.thresholds) {
            track.push({ id, band: band.id, from, dcIncrease: dcIncrease ?? track.at(-1)?.dcIncrease ?? 0 });
        }
    }
    return track;
}
