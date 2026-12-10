import { isSuccess } from '../core-results';
import type { Degree } from '../schema/common';
import type { DesignInput } from '../schema/design';
import type { Allocate } from './ids';
import { checkDescriptions, checkOptions, joinText } from './checks';
import { type EdgePointKind, type Notes, note } from './notes';
import { type SourceActivity, type SourceEvent, inOrder } from './source';

type PreparationInput = NonNullable<DesignInput['preparation']>;
type ActivityInput = NonNullable<PreparationInput['activities']>[number];
type ResultsInput = NonNullable<ActivityInput['results']>;
type ResultInput = NonNullable<ResultsInput[Degree]>;
type SourceResult = NonNullable<SourceActivity['results'][Degree]>;

/** The degree the players are shown: the one the result is faked as, if any. */
const degreeTheSourceShows = (degree: Degree, result: SourceResult): Degree => result.fakeDegreeOfSuccess ?? degree;

type Grant = { kind: EdgePointKind | null; basis: 'coreActivity' | 'shownDegree' };

/**
 * The Edge Point each result of a GM Core preparation activity gives (GM Core pg. 196 to 199, Preparation Activities,
 * https://2e.aonprd.com/Rules.aspx?ID=3071, as the pf2e-infiltration skill's core-rules.md section 8 records it):
 * null for none, `dud` for a false one that grants no benefit, `cursed` for one that turns the check into a critical
 * failure. Keyed by the ids the module gives its own copies of these activities (`defaultInfiltrationPreparations`).
 */
const CORE_ACTIVITY_GRANTS: Record<string, Partial<Record<Degree, EdgePointKind | null>>> = {
    bribeContact: { success: 'good', failure: 'dud', criticalFailure: 'dud' },
    forgeDocuments: { success: 'good', failure: 'dud', criticalFailure: 'cursed' },
    gainContact: { success: 'good', failure: null, criticalFailure: null },
    gossip: { criticalSuccess: null, success: null, failure: null, criticalFailure: null },
    scoutLocation: { success: 'good', failure: null, criticalFailure: 'cursed' },
    secureDisguises: { success: 'good', failure: null },
};

/**
 * What a result grants. For a core activity, what GM Core gives. Otherwise an assumption: the module records an Edge
 * Point for every outcome (its `infiltrationActivityIncreaseResultsOutcome`), and the design grants one only where the
 * players are shown a success, good when it is real and a dud when it is faked, which the GM can make cursed or leaky.
 */
function grantOf(activity: SourceActivity, degree: Degree, result: SourceResult): Grant | undefined {
    const core = CORE_ACTIVITY_GRANTS[activity.id]?.[degree];
    if (core !== undefined) return { kind: core, basis: 'coreActivity' };
    const shown = degreeTheSourceShows(degree, result);
    if (!isSuccess(shown)) return undefined;
    return { kind: shown === degree ? 'good' : 'dud', basis: 'shownDegree' };
}

/**
 * The Edge Point a result grants, named by the activity's `edgeLabel`, with the text of the degree shown for players
 * and, for any but a good one, the result's own text as the truth, as the module keeps it hidden.
 */
function edgePointGrant(activity: SourceActivity, degree: Degree, result: SourceResult, notes: Notes, id: string) {
    const grant = grantOf(activity, degree, result);
    if (!grant) return [];
    notes.push(note('edgePointGrantInferred', id, { degree, ...grant }));
    if (grant.kind === null) return [];
    const edgePoint = {
        kind: grant.kind,
        name: activity.edgeLabel || activity.name || id,
        playerText: activity.results[degreeTheSourceShows(degree, result)]?.description ?? '',
        gmTruth: grant.kind === 'good' ? '' : result.description,
    };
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
    const shown = degreeTheSourceShows(degree, result);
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
