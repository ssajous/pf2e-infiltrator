import { coreResultOnComplication } from '../core-results';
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
 * The AP effect for a result: what the source gave it, a negative amount included, as preparation results keep it.
 * On a complication with IP the design adds the core result's AP by itself, because such a complication is worked on
 * like an obstacle. Where the core result adds AP, only what the source gives beyond that is added, and a note says
 * what the core result adds. Where it adds none, on a success, the source's amount stands as it is.
 */
function resultApEffects(degree: Degree, sourceAp: number, hasIp: boolean, id: string, notes: Notes) {
    const coreAp = coreResultOnComplication(hasIp, degree)?.ap ?? 0;
    if (coreAp > 0) notes.push(note('apCountedByCoreResult', id, { degree, sourceAp, coreAp }));
    const amount = coreAp > 0 ? Math.max(sourceAp - coreAp, 0) : sourceAp;
    return amount === 0 ? [] : [{ kind: 'ap', amount } as const];
}

/**
 * The results the GM switched on, with their AP as an effect. The module shows the AP beside the result for the GM to
 * add; the design adds it when the GM presses that result.
 */
function resultsOf(source: SourceComplication, hasIp: boolean, id: string, notes: Notes): ResultsInput {
    const inUse = (Object.entries(source.results) as [Degree, SourceResult][]).filter(([, result]) => result.inUse);
    return Object.fromEntries(
        inUse.map(([degree, { description, awarenessPoints }]): [Degree, ResultInput] => [
            degree,
            { gmText: description, effects: resultApEffects(degree, awarenessPoints ?? 0, hasIp, id, notes) },
        ]),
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

/** The source does not say who rolls or whom a complication blocks: one PC, and the PCs who roll. */
const ASSUMED_ROLLERS = { rollers: 'onePc', blocks: 'rollers' } as const;

function complicationOf(source: SourceComplication, id: string, notes: Notes): ComplicationInput {
    const options = checkOptions(source.skillChecks, id, notes);
    const ip = source.infiltrationPoints?.max ?? 0;
    const results = resultsOf(source, ip > 0, id, notes);
    if (source.trigger !== '') notes.push(note('triggerAsText', id, { text: source.trigger }));
    // Who rolls only matters where there is something to roll.
    if (options.length > 0) notes.push(note('complicationRollersAssumed', id, ASSUMED_ROLLERS));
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
        rollers: { kind: ASSUMED_ROLLERS.rollers },
        blocks: ASSUMED_ROLLERS.blocks,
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
