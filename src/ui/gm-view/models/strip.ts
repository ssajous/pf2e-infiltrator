import type { ApPool } from '../../../rules/schema/effects';
import type { GmViewInput } from './input';
import { nameLookup } from './names';

interface TrackThresholdRow {
    id: string;
    from: number;
    dcIncrease: number;
    reached: boolean;
    current: boolean;
    /** The names of the complications that trigger the first time it is reached. */
    firstTime: string[];
}

interface TrackBandRow {
    id: string;
    name: string;
    reached: boolean;
    current: boolean;
    thresholds: TrackThresholdRow[];
}

interface JumpButton {
    band: string;
    name: string;
    /** The visible AP the jump adds. */
    ap: number;
    /** A jump was already made this encounter, so this one asks first. */
    needsConfirmation: boolean;
}

export interface Outcome {
    failed?: { gmText: string };
    /** The success text, and the band's own `successText` when it has one. */
    succeeded?: { gmText: string; bandText: string };
}

export interface StripModel {
    round: number;
    /** What one round is in the fiction (the design's `round`), or '' when the design does not say. */
    roundLength: string;
    paused: boolean;
    /** The AP the next End round adds. */
    nextClock: number;
    ap: Record<ApPool, number>;
    total: number;
    failAt: number;
    /**
     * The band in force, with what it and the threshold in force mean for the GM (their GM texts, '' when none).
     * Absent below a first threshold that starts above 0.
     */
    band?: { name: string; gmText: string; thresholdGmText: string };
    dcIncrease: number;
    /** Absent when the design offers no jump or there is no higher band. */
    jump?: JumpButton;
    track: TrackBandRow[];
    reasons: { id: string; label: string; fight: boolean }[];
    outcome: Outcome;
}

function trackOf(input: GmViewInput): TrackBandRow[] {
    const { design, state } = input;
    const name = nameLookup(input);
    return design.awareness.bands.map((band) => {
        const bandState = state.awareness.bands.find(({ id }) => id === band.id);
        return {
            id: band.id,
            name: band.name,
            reached: bandState?.reached ?? false,
            current: bandState?.current ?? false,
            thresholds: state.awareness.track
                .filter((step) => step.band === band.id)
                .map(({ id, from, dcIncrease, reached, current, firstTime }) => ({
                    id,
                    from,
                    dcIncrease,
                    reached,
                    current,
                    firstTime: firstTime.map(name),
                })),
        };
    });
}

function jumpOf(input: GmViewInput): JumpButton | undefined {
    const { design, state } = input;
    const { target, needsConfirmation } = state.awareness.jump;
    if (!design.awareness.jump.offered || !target) return undefined;
    return { band: target.band, name: nameLookup(input)(target.band), ap: target.ap, needsConfirmation };
}

/** Failure and success are shown with their texts; neither stops anything (spec section 8). */
function outcomeOf({ design, state }: GmViewInput): Outcome {
    const band = design.awareness.bands.find(({ id }) => id === state.awareness.band);
    return {
        ...(state.failed && { failed: { gmText: design.awareness.failure.gmText } }),
        ...(state.succeeded && { succeeded: { gmText: design.success.gmText, bandText: band?.successText ?? '' } }),
    };
}

/** The top strip: the round and the clock, the Awareness Points, the band, the jump, the track and the reasons. */
export function stripModel(input: GmViewInput): StripModel {
    const { design, state } = input;
    const band = design.awareness.bands.find(({ id }) => id === state.awareness.band);
    const jump = jumpOf(input);
    return {
        round: state.round,
        roundLength: design.round,
        paused: state.clock.paused,
        nextClock: state.clock.nextAmount,
        ap: { visible: state.ap.visible, hidden: state.ap.hidden },
        total: state.ap.total,
        failAt: state.awareness.failAt,
        ...(band && {
            band: {
                name: band.name,
                gmText: band.gmText,
                thresholdGmText: band.thresholds.find(({ id }) => id === state.awareness.threshold)?.gmText ?? '',
            },
        }),
        dcIncrease: state.awareness.dcIncrease,
        ...(jump && { jump }),
        track: trackOf(input),
        reasons: design.awareness.reasons.map(({ id, label, fight }) => ({ id, label, fight })),
        outcome: outcomeOf(input),
    };
}
