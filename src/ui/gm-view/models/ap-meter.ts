import type { StripModel } from './strip';

/** A compact track: the AP total against the failure point, split into visible and hidden, with a tick per band. */
export interface ApMeter {
    visiblePct: number;
    hiddenPct: number;
    ticks: { name: string; pct: number; reached: boolean }[];
}

const percentOf = (amount: number, failAt: number): number =>
    failAt > 0 ? Math.min(100, Math.round((amount / failAt) * 100)) : 0;

export function apMeterModel({ ap, failAt, track }: Pick<StripModel, 'ap' | 'failAt' | 'track'>): ApMeter {
    const visiblePct = percentOf(ap.visible, failAt);
    return {
        visiblePct,
        hiddenPct: Math.min(100 - visiblePct, percentOf(ap.hidden, failAt)),
        ticks: track.flatMap(({ name, reached, thresholds }) =>
            thresholds.length && thresholds[0].from > 0
                ? [{ name, pct: percentOf(thresholds[0].from, failAt), reached }]
                : [],
        ),
    };
}
