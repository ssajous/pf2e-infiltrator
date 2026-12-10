import { isSuccess } from '../core-results';
import { shownDegree } from '../results';
import type { EventOf } from '../schema/events';
import type { Activity } from '../schema/preparation';
import { holds, optionStates } from './options';
import { type Replay, memberIds } from './replay';
import type { ActivityState, PreparationState } from './state';

type Unavailable = NonNullable<ActivityState['unavailable']>;

/** Notes a preparation result. What it brings about is applied by the event handler. */
export function noteResult({ ledger }: Replay, event: EventOf<'preparationResult'>): void {
    ledger.preparationResults.push(event);
}

const resultsOf = ({ ledger }: Replay, activity: string): EventOf<'preparationResult'>[] =>
    ledger.preparationResults.filter((result) => result.activity === activity);

/** An activity has succeeded when a result on it was a success by its true degree, whatever the players were shown. */
export const hasSucceeded = (replay: Replay, activity: string): boolean =>
    resultsOf(replay, activity).some(({ degree }) => isSuccess(degree));

/** The days of preparation so far: the first, and each extra day the party took. */
const daysSpent = ({ ledger }: Replay): number => 1 + ledger.extraDaysTaken.size;

/**
 * How many attempts are left under a limit. The design's limits are for one day of preparation, so each extra day
 * taken allows as many again. This reading is not in the spec; it lives here alone.
 */
const limitOverDays = (replay: Replay, limitPerDay: number): number => limitPerDay * daysSpent(replay);

function leftUnder(replay: Replay, limitPerDay: number | undefined, used: number): { attemptsLeft?: number } {
    if (limitPerDay === undefined) return {};
    return { attemptsLeft: Math.max(0, limitOverDays(replay, limitPerDay) - used) };
}

// An activity that has run out says so, whatever its requirements: meeting them would not bring it back.
export function whyActivityUnavailable(replay: Replay, activity: Activity): Unavailable | undefined {
    const { limits } = replay.design.preparation;
    const { maxAttempts, requirements } = activity;
    if (maxAttempts !== undefined && resultsOf(replay, activity.id).length >= maxAttempts) return 'attempts';
    if (leftUnder(replay, limits.perParty, replay.ledger.preparationResults.length).attemptsLeft === 0)
        return 'partyLimit';
    return requirements.condition === undefined || holds(replay, requirements.condition) ? undefined : 'requirements';
}

/** Preparation checks are not obstacle checks, so no DC increase applies to their options. */
const NO_DC_INCREASE = 0;

function activityState(replay: Replay, activity: Activity): ActivityState {
    const results = resultsOf(replay, activity.id);
    const unavailable = whyActivityUnavailable(replay, activity);
    const attemptsLeft =
        activity.maxAttempts === undefined ? {} : { attemptsLeft: Math.max(0, activity.maxAttempts - results.length) };
    return {
        available: unavailable === undefined,
        ...(unavailable !== undefined && { unavailable }),
        attempts: results.length,
        ...attemptsLeft,
        attemptedBy: [...new Set(results.flatMap(({ pc }) => pc ?? []))],
        succeeded: hasSucceeded(replay, activity.id),
        results: results.map(({ id, pc, degree, option }) => ({
            event: id,
            ...(pc !== undefined && { pc }),
            degree,
            // The degree the players are shown: the result's `fakeAs` when the design gives one.
            shown: shownDegree(activity.results, degree),
            ...(option !== undefined && { option }),
        })),
        options: optionStates(replay, activity.options, NO_DC_INCREASE),
    };
}

/** A PC has used up the attempts the limit for one PC gives over the days taken. */
/** How many preparation results a PC has had. */
const attemptsBy = ({ ledger }: Replay, pc: string): number =>
    ledger.preparationResults.filter((result) => result.pc === pc).length;

export function pcIsOverLimit(replay: Replay, pc: string): boolean {
    return leftUnder(replay, replay.design.preparation.limits.perPc, attemptsBy(replay, pc)).attemptsLeft === 0;
}

export function preparationState(replay: Replay): PreparationState {
    const { design, ledger } = replay;
    const { limits, activities, extraDays } = design.preparation;
    return {
        // Preparation is over once the run has left the preparation phase, which the start of the infiltration does.
        locked: ledger.phase !== 'preparation',
        days: daysSpent(replay),
        attempts: ledger.preparationResults.length,
        ...leftUnder(replay, limits.perParty, ledger.preparationResults.length),
        ...(limits.perParty !== undefined && { partyLimit: limitOverDays(replay, limits.perParty) }),
        pcs: Object.fromEntries(
            memberIds(replay).map((pc) => [
                pc,
                { attempts: attemptsBy(replay, pc), ...leftUnder(replay, limits.perPc, attemptsBy(replay, pc)) },
            ]),
        ),
        activities: Object.fromEntries(activities.map((activity) => [activity.id, activityState(replay, activity)])),
        extraDays: Object.fromEntries(extraDays.map(({ id }) => [id, { taken: ledger.extraDaysTaken.has(id) }])),
    };
}
