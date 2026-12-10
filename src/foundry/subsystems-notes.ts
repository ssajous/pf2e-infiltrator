// What the import dialog and the notes page say about a converted PF2e Subsystems event: the converter's notes,
// grouped by kind, the ones that change play at the table first, each as a language key and the values that fill it.
// Pure, and here so that both the API and the interface may read it; the wording itself is done with Foundry's i18n.
import type { ConversionNote } from '../rules/subsystems-import';
import type { Design } from '../rules/schema/design';

type NoteCode = ConversionNote['code'];

/**
 * Whether a kind of note changes what happens at the table (shown first, so the GM checks it before running the
 * design), or only says what the converter left out or how it named things. Typed over every code, so a note the
 * converter adds fails to compile here until it is placed.
 */
const CHANGES_PLAY: Record<NoteCode, boolean> = {
    edgePointGrantInferred: true,
    obstacleHidden: true,
    failAtFromHighestBreakpoint: true,
    failAtFromIp: true,
    complicationRollersAssumed: true,
    dcAdjustmentChosen: true,
    checkWithoutStatistic: true,
    unknownStatistic: true,
    actionStatisticDropped: true,
    apCountedByCoreResult: true,
    resultsWithoutCheck: true,
    triggerAsText: true,
    opportunityResolvedByGm: true,
    objectivesCompleteWhenAllOvercome: true,
    coreClockAssumed: true,
    levelDcFromPartyLevel: true,
    breakpointTextGmOnly: true,
    idChanged: false,
    startBandAdded: false,
    bandsNamedByAp: false,
    translationKey: false,
    labelNotCarried: false,
    preparationNotUsed: false,
    textNotCarried: false,
    liveProgressIgnored: false,
};

/** Every note code, for the strings' coverage test. */
export const NOTE_CODES = Object.keys(CHANGES_PLAY) as NoteCode[];

/** The three the brief names come first of all: an inferred Edge Point, a dropped hidden flag, the failure point. */
const FIRST: NoteCode[] = ['edgePointGrantInferred', 'obstacleHidden', 'failAtFromHighestBreakpoint'];

const rank = (code: NoteCode): number => {
    const first = FIRST.indexOf(code);
    if (first >= 0) return first;
    return CHANGES_PLAY[code] ? FIRST.length : FIRST.length + 1;
};

/** A value that fills a placeholder: a language key to look up, or a value as it is. */
export type Word = { key: string } | { keys: string[] } | { text: string | number };

export interface NoteLine {
    /** The note's language key under `Import.Note`. */
    code: NoteCode;
    /** The element the note is about, by name, or none for the event as a whole. */
    element?: string;
    words: Record<string, Word>;
}

export interface NoteGroup {
    code: NoteCode;
    changesPlay: boolean;
    lines: NoteLine[];
}

const text = (value: string | number): Word => ({ text: value });
const list = (values: (string | number)[]): Word => ({ text: values.join(', ') });
const degree = (value: string): Word => ({ key: `Degree.${value}` });
const degrees = (values: string[]): Word => ({ keys: values.map((value) => `Degree.${value}`) });

type NoteData<Code extends NoteCode> = Extract<ConversionNote, { code: Code }>['data'];

/**
 * The language keys the notes look up beyond their own lines, typed over every value the converter can give, so a
 * new value fails to compile until it has a key; the coverage test reads them from here.
 */
export const NOTE_WORD_KEYS = {
    grantBasis: {
        coreActivity: 'Import.GrantBasis.coreActivity',
        shownDegree: 'Import.GrantBasis.shownDegree',
    } satisfies Record<NoteData<'edgePointGrantInferred'>['basis'], string>,
    grantKind: {
        good: 'GmView.EdgePoints.Kind.good',
        dud: 'GmView.EdgePoints.Kind.dud',
        cursed: 'GmView.EdgePoints.Kind.cursed',
        none: 'Import.NoGrant',
    } satisfies Record<NonNullable<NoteData<'edgePointGrantInferred'>['kind']> | 'none', string>,
    field: {
        premise: 'Import.Field.premise',
        gmNotes: 'Import.Field.gmNotes',
        background: 'Import.Field.background',
        description: 'Import.Field.description',
    } satisfies Record<NoteData<'textNotCarried'>['field'], string>,
    none: 'Import.None',
};

/** The placeholders of a note: its data as words, lists joined, degrees and kinds by their language keys. */
function wordsOf(note: ConversionNote): Record<string, Word> {
    switch (note.code) {
        case 'edgePointGrantInferred':
            return {
                degree: degree(note.data.degree),
                kind: { key: NOTE_WORD_KEYS.grantKind[note.data.kind ?? 'none'] },
                basis: { key: NOTE_WORD_KEYS.grantBasis[note.data.basis] },
            };
        case 'apCountedByCoreResult':
            return {
                degree: degree(note.data.degree),
                sourceAp: text(note.data.sourceAp),
                coreAp: text(note.data.coreAp),
            };
        case 'resultsWithoutCheck':
            return { degrees: degrees(note.data.degrees) };
        case 'failAtFromHighestBreakpoint':
            return {
                breakpoint: text(note.data.breakpoint),
                failAt: text(note.data.failAt),
                dcIncrease: note.data.dcIncrease === null ? { key: NOTE_WORD_KEYS.none } : text(note.data.dcIncrease),
            };
        case 'dcAdjustmentChosen':
            return { option: text(note.data.option), chosen: text(note.data.chosen), choices: list(note.data.choices) };
        case 'textNotCarried':
            return { field: { key: NOTE_WORD_KEYS.field[note.data.field] }, text: text(note.data.text) };
        case 'liveProgressIgnored':
            return {
                awarenessPoints: text(note.data.awarenessPoints),
                hiddenAwarenessPoints: text(note.data.hiddenAwarenessPoints),
                infiltrationPoints: text(note.data.infiltrationPoints),
                outcomes: text(note.data.outcomes),
                edgePoints: text(note.data.edgePoints),
            };
        default:
            return Object.fromEntries(
                Object.entries(note.data).map(([field, value]) => [
                    field,
                    Array.isArray(value) ? list(value) : text(String(value)),
                ]),
            );
    }
}

/** The design's name for an element id, of any kind a note can be about. */
function elementName(design: Design, id: string): string {
    const lists: { id: string; name: string }[][] = [
        design.objectives,
        design.obstacles,
        design.complications,
        design.opportunities,
        design.preparation.activities,
        design.awareness.bands,
    ];
    return lists.flat().find((element) => element.id === id)?.name ?? id;
}

/** A converted event's notes, grouped by kind: those that change play first, in the order of `FIRST`, then the rest. */
export function noteGroups(design: Design, notes: ConversionNote[]): NoteGroup[] {
    const codes = [...new Set(notes.map(({ code }) => code))].sort((a, b) => rank(a) - rank(b));
    return codes.map((code) => {
        const lines = notes
            .filter((note) => note.code === code)
            .map((note): NoteLine => ({
                code,
                ...(note.elementId !== undefined && { element: elementName(design, note.elementId) }),
                words: wordsOf(note),
            }));
        // An Edge Point the converter assumed from the degree shown matters more than one GM Core gives.
        if (code === 'edgePointGrantInferred') lines.sort((a, b) => assumedFirst(a) - assumedFirst(b));
        return { code, changesPlay: CHANGES_PLAY[code], lines };
    });
}

const assumedFirst = ({ words }: NoteLine): number =>
    'key' in words.basis && words.basis.key === NOTE_WORD_KEYS.grantBasis.shownDegree ? 0 : 1;

/** Text pasted into the dialog, read as JSON. Text that is not JSON never reaches the converter. */
export function parsedExport(text: string): { ok: true; raw: unknown } | { ok: false } {
    try {
        return { ok: true, raw: JSON.parse(text) };
    } catch {
        return { ok: false };
    }
}
