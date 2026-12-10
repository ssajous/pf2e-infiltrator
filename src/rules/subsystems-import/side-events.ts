import type { Degree } from '../schema/common';
import type { DesignInput } from '../schema/design';
import type { Allocate } from './ids';
import { checkDescriptions, checkOptions, joinText } from './checks';
import { type Notes, note } from './notes';
import { type SourceComplication, type SourceEvent, type SourceOpportunity, inOrder } from './source';

type ComplicationInput = NonNullable<DesignInput['complications']>[number];
type OpportunityInput = NonNullable<DesignInput['opportunities']>[number];
type ResultsInput = NonNullable<ComplicationInput['results']>;

/** Plain text made safe to put in the GM's rich text. */
function paragraph(plain: string): string {
    const escaped = plain.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return `<p>${escaped}</p>`;
}

/**
 * The results the GM switched on, with their AP as an effect. The module shows the AP beside the result for the GM to
 * add; the design adds it when the GM presses that result.
 */
function resultsOf(results: SourceComplication['results']): ResultsInput {
    return Object.fromEntries(
        (Object.entries(results) as [Degree, NonNullable<SourceComplication['results'][Degree]>][])
            .filter(([, result]) => result.inUse)
            .map(([degree, { description, awarenessPoints }]) => [
                degree,
                { gmText: description, effects: awarenessPoints ? [{ kind: 'ap', amount: awarenessPoints }] : [] },
            ]),
    );
}

function complicationOf(source: SourceComplication, id: string, notes: Notes): ComplicationInput {
    const options = checkOptions(source.skillChecks, id, notes);
    const ip = source.infiltrationPoints?.max ?? 0;
    if (source.trigger !== '') notes.push(note('triggerAsText', id, { text: source.trigger }));
    return {
        id,
        name: source.name,
        gmText: joinText(
            source.trigger === '' ? '' : paragraph(source.trigger),
            source.description,
            ...checkDescriptions(source.skillChecks),
        ),
        options,
        results: resultsOf(source.results),
        ...(ip > 0 ? { ip } : {}),
        // Without a check, resolving it is the GM's word alone.
        ...(options.length === 0 ? { automaticResult: {} } : {}),
    };
}

function opportunityOf(source: SourceOpportunity, id: string, notes: Notes): OpportunityInput {
    notes.push(note('opportunityResolvedByGm', id, {}));
    return {
        id,
        name: source.name,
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
