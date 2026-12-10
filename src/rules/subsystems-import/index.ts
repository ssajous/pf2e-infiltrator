// Converts the export file of the PF2e Subsystems module, version 0.8.10, into designs. The format was read from that
// module's own source: `SystemExport.export` (what the file holds), `SystemImport.importEvents` (what it resets on
// import: the live progress), the data models `Infiltration`, `Preparations` and `InfiltrationSettings`, the
// helpers `degreeOfSuccessFields`, `resultsField`, `getDCAdjustmentNumber` and `getSelfDC`, the getters
// `totalInfiltrationPoints` and `awarenessDCIncrease`, and `infiltrationActivityIncreaseResultsOutcome`. Each event
// keeps its ids as design ids, and its live progress is ignored (spec section 12).
import { DESIGN_SCHEMA_VERSION } from '../migrations';
import { type Design, type DesignInput, parseDesign } from '../schema/design';
import { type SchemaError, schemaErrors } from '../schema/errors';
import { awarenessOf } from './awareness';
import { idAllocator } from './ids';
import { type Notes, note } from './notes';
import { objectivesOf } from './objectives';
import { noteLiveProgress } from './live-progress';
import { preparationOf } from './preparation';
import { complicationsOf, opportunitiesOf } from './side-events';
import { type SourceEvent, exportSchema } from './source';

export type { ConversionNote } from './notes';

/** One infiltration event of the export, as a design, with the notes the importer should show the GM. */
export interface ConvertedInfiltration {
    sourceId: string;
    /** The event's name, for the design journal: a design has no name of its own. */
    name: string;
    design: Design;
    notes: Notes;
}

/**
 * What is wrong with the input, where. Besides the validator's own codes: `noInfiltrations` (the file holds no
 * infiltration event) and `designInvalid` (what an event converts to does not parse; `data.errors` says why).
 */
export type ConversionError = SchemaError;

export type SubsystemsConversion =
    { ok: true; infiltrations: ConvertedInfiltration[] } | { ok: false; errors: ConversionError[] };

/** What the event has that the design has no field for. */
function noteEventText(event: SourceEvent, notes: Notes): void {
    for (const field of ['premise', 'gmNotes', 'background'] as const)
        if (event[field] !== '') notes.push(note('textNotCarried', undefined, { field, text: event[field] }));
}

// The module adds no AP at the end of a round; the GM does it by hand. The design's clock defaults to the core rule.
function designOf(event: SourceEvent, notes: Notes): DesignInput {
    const allocate = idAllocator(notes, 'element');
    const awareness = awarenessOf(event, allocate, notes);
    const { objectives, obstacles } = objectivesOf(event, allocate, notes);
    notes.push(note('coreClockAssumed', undefined, {}));
    return {
        schemaVersion: DESIGN_SCHEMA_VERSION,
        awareness,
        objectives,
        obstacles,
        complications: complicationsOf(event, allocate, notes),
        opportunities: opportunitiesOf(event, allocate, notes),
        preparation: preparationOf(event, allocate, notes),
    };
}

/**
 * The module reads a level-based DC at the highest level among the party's members for the GM, and at a player's own
 * character's level for that player (`getSelfDC`); the design reads it at the party's level.
 */
function noteLevelDcs(design: DesignInput, notes: Notes): void {
    const options = [
        ...(design.obstacles ?? []),
        ...(design.complications ?? []),
        ...(design.preparation?.activities ?? []),
    ].flatMap((element) => element.options ?? []);
    if (options.some(({ dc }) => dc?.kind === 'level')) notes.push(note('levelDcFromPartyLevel', undefined, {}));
}

type EventConversion = { ok: true; infiltration: ConvertedInfiltration } | { ok: false; error: ConversionError };

function convertEvent(event: SourceEvent): EventConversion {
    const notes: Notes = [];
    noteEventText(event, notes);
    const input = designOf(event, notes);
    noteLevelDcs(input, notes);
    const parsed = parseDesign(input);
    noteLiveProgress(event, notes);
    if (!parsed.ok)
        return {
            ok: false,
            error: { path: ['infiltration', event.id], code: 'designInvalid', data: { errors: parsed.errors } },
        };
    return {
        ok: true,
        infiltration: { sourceId: event.id, name: event.name || event.id, design: parsed.design, notes },
    };
}

/** Every infiltration event of a PF2e Subsystems export file, as designs. Input that is not one returns errors. */
export function convertSubsystemsExport(raw: unknown): SubsystemsConversion {
    const parsed = exportSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, errors: schemaErrors(parsed.error) };
    const events = Object.values(parsed.data.infiltration);
    if (events.length === 0)
        return { ok: false, errors: [{ path: ['infiltration'], code: 'noInfiltrations', data: {} }] };
    const conversions = events.map(convertEvent);
    const errors = conversions.flatMap((conversion) => (conversion.ok ? [] : [conversion.error]));
    if (errors.length > 0) return { ok: false, errors };
    return {
        ok: true,
        infiltrations: conversions.flatMap((conversion) => (conversion.ok ? [conversion.infiltration] : [])),
    };
}
