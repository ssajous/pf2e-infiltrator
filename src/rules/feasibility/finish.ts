import type { TrackThreshold } from '../awareness';

export interface ThresholdReading {
    threshold: string;
    band: string;
    from: number;
    /** `from` over the expected AP. None when no AP is expected, rather than an infinite ratio. */
    ratio: number | null;
}

/** Where the run is expected to finish, for one number of Edge Points. */
export interface Finish {
    edgePoints: number;
    expectedAp: number;
    thresholds: ThresholdReading[];
    failAt: { ap: number; ratio: number | null };
    /** The band of the last threshold at or below the expected AP. None while the AP is below the first threshold. */
    band: string | null;
    reachesFailAt: boolean;
}

const ratioTo =
    (expectedAp: number) =>
    (ap: number): number | null =>
        expectedAp > 0 ? ap / expectedAp : null;

export function finish(track: TrackThreshold[], failAt: number, expectedAp: number, edgePoints: number): Finish {
    const ratio = ratioTo(expectedAp);
    const current = track.filter(({ from }) => from <= expectedAp).at(-1);
    return {
        edgePoints,
        expectedAp,
        thresholds: track.map(({ id, band, from }) => ({ threshold: id, band, from, ratio: ratio(from) })),
        failAt: { ap: failAt, ratio: ratio(failAt) },
        band: current?.band ?? null,
        reachesFailAt: expectedAp >= failAt,
    };
}
