import { isSuccess } from '../core-results';
import type { Degree } from '../schema/common';
import type { DesignInput } from '../schema/design';
import type { Allocate } from './ids';
import { checkDescriptions, checkOptions, joinText } from './checks';
import { type Notes, note } from './notes';
import { type SourceActivity, type SourceEvent, inOrder } from './source';

type PreparationInput = NonNullable<DesignInput['preparation']>;
type ActivityInput = NonNullable<PreparationInput['activities']>[number];
type ResultsInput = NonNullable<ActivityInput['results']>;
type ResultInput = NonNullable<ResultsInput[Degree]>;
type SourceResult = NonNullable<SourceActivity['results'][Degree]>;

/** The degree the players are shown: the one the result is faked as, if any. */
const shownDegree = (degree: Degree, result: SourceResult): Degree => result.fakeDegreeOfSuccess ?? degree;

/**
 * The Edge Point a result grants. The module records one for every outcome (its
 * `infiltrationActivityIncreaseResultsOutcome`), named by the activity's `edgeLabel`, with the text of the degree
 * shown and the real text kept hidden when the result is faked. The design grants one only where the players are
 * shown a success: a real one is good, a faked one is a dud, which the GM can make cursed or leaky.
 */
function edgePointGrant(activity: SourceActivity, degree: Degree, result: SourceResult, notes: Notes, id: string) {
    const shown = shownDegree(degree, result);
    if (!isSuccess(shown)) return [];
    const faked = shown !== degree;
    const kind = faked ? 'dud' : 'good';
    notes.push(note('edgePointGrantInferred', id, { degree, kind }));
    const edgePoint = {
        kind,
        name: activity.edgeLabel || activity.name || id,
        playerText: activity.results[shown]?.description ?? '',
        gmTruth: faked ? result.description : '',
    } as const;
    return [{ kind: 'grantEdgePoint', edgePoint } as const];
}

/**
 * A result the GM switched on. Players are shown the text of the degree a result is faked as, and the module shows
 * them the text of the degree they see (the Edge Point it records), so a faked result keeps its own text for the GM
 * only. Its AP goes to the hidden pool, as all preparation AP does in the design.
 */
function resultOf(
    activity: SourceActivity,
    degree: Degree,
    result: SourceResult,
    notes: Notes,
    id: string,
): ResultInput {
    const shown = shownDegree(degree, result);
    const faked = shown !== degree;
    const ap = result.awarenessPoints ? [{ kind: 'ap', amount: result.awarenessPoints, pool: 'hidden' } as const] : [];
    return {
        gmText: result.description,
        playerText: faked ? '' : result.description,
        ...(faked ? { fakeAs: shown } : {}),
        effects: [...ap, ...edgePointGrant(activity, degree, result, notes, id)],
    };
}

function resultsOf(activity: SourceActivity, notes: Notes, id: string): ResultsInput {
    return Object.fromEntries(
        (Object.entries(activity.results) as [Degree, SourceResult][])
            .filter(([, result]) => result.inUse)
            .map(([degree, result]) => [degree, resultOf(activity, degree, result, notes, id)]),
    );
}

/** An activity's rules text belongs to its compendium entry, which the source does not name, so it is only noted. */
function noteDescription(source: SourceActivity, id: string, notes: Notes): void {
    const text = joinText(source.description, ...checkDescriptions(source.skillChecks));
    if (text !== '') notes.push(note('textNotCarried', id, { field: 'description', text }));
}

function activityOf(source: SourceActivity, id: string, notes: Notes): ActivityInput {
    noteDescription(source, id, notes);
    return {
        id,
        name: source.name || id,
        traits: source.tags,
        hidden: source.hidden,
        cost: source.cost,
        requirements: { text: source.requirements },
        options: checkOptions(source.skillChecks, id, notes),
        ...(source.maxAttempts && source.maxAttempts > 0 ? { maxAttempts: source.maxAttempts } : {}),
        results: resultsOf(source, notes, id),
    };
}

/** The activities, when preparation is switched on in the source. The source sets no limits. */
export function preparationOf(event: SourceEvent, allocate: Allocate, notes: Notes): PreparationInput {
    const { usesPreparation, activities } = event.preparations;
    const sources = inOrder(activities);
    if (!usesPreparation) {
        if (sources.length > 0) notes.push(note('preparationNotUsed', undefined, { activities: sources.length }));
        return {};
    }
    return { activities: sources.map((source) => activityOf(source, allocate(source.id), notes)) };
}
