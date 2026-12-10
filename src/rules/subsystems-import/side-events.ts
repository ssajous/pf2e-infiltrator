import { CORE_RESULTS } from '../core-results';
import type { Degree } from '../schema/common';
import type { DesignInput } from '../schema/design';
import { checkDescriptions, checkOptions, joinText } from './checks';
import type { Allocate } from './ids';
import { type Notes, note } from './notes';
import { type SourceComplication, type SourceEvent, type SourceOpportunity, inOrder } from './source';

type ComplicationInput = NonNullable<DesignInput['complications']>[number];
type OpportunityInput = NonNullable<DesignInput['opportunities']>[number];
type ResultsInput = NonNullable<ComplicationInput['results']>;
type ResultInput = NonNullable<ResultsInput[Degree]>;
type SourceResult = NonNullable<SourceComplication['results'][Degree]>;

/** Plain text made safe to put in the GM's rich text. */
function paragraph(plain: string): string {
    const escaped = plain.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return `<p>${escaped}</p>`;
}

/**
 * The AP the design adds for a result: what the source gave it, less the core result's AP on a complication with IP,
 * which the design adds by itself because such a complication is worked on like an obstacle.
 */
function resultAp(degree: Degree, sourceAp: number, hasIp: boolean, id: string, notes: Notes): number {
    const coreAp = hasIp ? CORE_RESULTS[degree].ap : 0;
    if (sourceAp > 0 && coreAp > 0) notes.push(note('apCountedByCoreResult', id, { degree, sourceAp, coreAp }));
    return sourceAp - coreAp;
}

/**
 * The results the GM switched on, with their AP as an effect. The module shows the AP beside the result for the GM to
 * add; the design adds it when the GM presses that result.
 */
function resultsOf(source: SourceComplication, hasIp: boolean, id: string, notes: Notes): ResultsInput {
    const inUse = (Object.entries(source.results) as [Degree, SourceResult][]).filter(([, result]) => result.inUse);
    return Object.fromEntries(
        inUse.map(([degree, { description, awarenessPoints }]): [Degree, ResultInput] => {
            const amount = resultAp(degree, awarenessPoints ?? 0, hasIp, id, notes);
            return [degree, { gmText: description, effects: amount > 0 ? [{ kind: 'ap', amount }] : [] }];
        }),
    );
}

/**
 * Without a check, a complication resolves by its automatic result: the one result the GM switched on, or nothing
 * beyond the GM's word when there are several to choose from.
 */
function withoutCheck(results: ResultsInput, id: string, notes: Notes): Partial<ComplicationInput> {
    const entries = Object.entries(results) as [Degree, ResultInput][];
    if (entries.length === 1) return { results: {}, automaticResult: entries[0][1] };
    if (entries.length > 1) notes.push(note('resultsWithoutCheck', id, { degrees: entries.map(([degree]) => degree) }));
    return { automaticResult: {} };
}

function complicationOf(source: SourceComplication, id: string, notes: Notes): ComplicationInput {
    const options = checkOptions(source.skillChecks, id, notes);
    const ip = source.infiltrationPoints?.max ?? 0;
    const results = resultsOf(source, ip > 0, id, notes);
    if (source.trigger !== '') notes.push(note('triggerAsText', id, { text: source.trigger }));
    return {
        id,
        name: source.name || id,
        gmText: joinText(
            source.trigger === '' ? '' : paragraph(source.trigger),
            source.description,
            ...checkDescriptions(source.skillChecks),
        ),
        options,
        results,
        ...(ip > 0 ? { ip } : {}),
        ...(options.length === 0 ? withoutCheck(results, id, notes) : {}),
    };
}

function opportunityOf(source: SourceOpportunity, id: string, notes: Notes): OpportunityInput {
    notes.push(note('opportunityResolvedByGm', id, {}));
    return {
        id,
        name: source.name || id,
        gmText: source.description,
        requirements: { text: source.requirements },
        availability: 'repeatable',
        automaticResult: {},
    };
}

export function complicationsOf(event: SourceEvent, allocate: Allocate, notes: Notes): ComplicationInput[] {
    return inOrder(event.complications).map((source) => complicationOf(source, allocate(source.id), notes));
}

export function opportunitiesOf(event: SourceEvent, allocate: Allocate, notes: Notes): OpportunityInput[] {
    return inOrder(event.opportunities).map((source) => opportunityOf(source, allocate(source.id), notes));
}
