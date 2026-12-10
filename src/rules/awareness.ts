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

/** The threshold in force at a total: the last one at or below it. None below the first threshold. */
export const thresholdAt = (track: TrackThreshold[], total: number): TrackThreshold | undefined =>
    track.filter(({ from }) => from <= total).at(-1);

/** Where a band starts: its first threshold. None for a band the track does not have. */
export const bandStart = (track: TrackThreshold[], band: string): number | undefined =>
    track.find((step) => step.band === band)?.from;

/** Where a threshold starts. None for a threshold the track does not have. */
export const thresholdStart = (track: TrackThreshold[], threshold: string): number | undefined =>
    track.find(({ id }) => id === threshold)?.from;

/**
 * Whether a run whose total has been as high as `highestTotalAp` has reached a total: it has been at or above it at
 * some point, even if it has dropped since. Bands, thresholds and failure are all reached in this one sense.
 */
export const hasReached = ({ highestTotalAp }: { highestTotalAp: number }, total: number): boolean =>
    highestTotalAp >= total;
