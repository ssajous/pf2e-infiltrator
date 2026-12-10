import { type TrackThreshold, thresholdTrack } from '../awareness';
import type { Awareness } from '../schema/awareness';
import { type DesignWarning, warning } from './warnings';

type Step = [previous: TrackThreshold, threshold: TrackThreshold];

const steps = (track: TrackThreshold[]): Step[] => track.slice(1).map((threshold, index) => [track[index], threshold]);

function startWarnings([first]: TrackThreshold[]): DesignWarning[] {
    return first && first.from > 0 ? [warning('thresholdsStartAboveZero', first.id, { from: first.from })] : [];
}

function orderWarnings(track: TrackThreshold[]): DesignWarning[] {
    return steps(track)
        .filter(([previous, threshold]) => threshold.from <= previous.from)
        .map(([previous, { id, from }]) =>
            warning('thresholdOutOfOrder', id, { from, previous: previous.id, previousFrom: previous.from }),
        );
}

function emptyBandWarnings(awareness: Awareness): DesignWarning[] {
    return awareness.bands
        .filter((band) => band.thresholds.length === 0)
        .map((band) => warning('bandWithoutThreshold', band.id, {}));
}

function dcIncreaseWarnings(track: TrackThreshold[]): DesignWarning[] {
    return steps(track)
        .filter(([previous, threshold]) => threshold.dcIncrease < previous.dcIncrease)
        .map(([previous, { id, dcIncrease }]) =>
            warning('dcIncreaseDrops', id, { dcIncrease, previous: previous.dcIncrease }),
        );
}

function failAtWarnings(awareness: Awareness, track: TrackThreshold[]): DesignWarning[] {
    const last = track.at(-1);
    if (!last || awareness.failAt > last.from) return [];
    return [warning('failAtNotAboveLastThreshold', last.id, { failAt: awareness.failAt, from: last.from })];
}

export function thresholdWarnings(awareness: Awareness): DesignWarning[] {
    const track = thresholdTrack(awareness);
    return [
        ...startWarnings(track),
        ...orderWarnings(track),
        ...emptyBandWarnings(awareness),
        ...dcIncreaseWarnings(track),
        ...failAtWarnings(awareness, track),
    ];
}
