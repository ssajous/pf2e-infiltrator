// Imports converted PF2e Subsystems events as design journals: the import dialog and the macro API both call this.
// Each event becomes one new journal made with Foundry's own `importFromJSON` on a stub (`createDesignJournal`), with
// the converter's notes kept on a plain text page beside the design page. Nothing is read from or written to the other
// module's settings.
import { type ConversionError, type ConvertedInfiltration, convertSubsystemsExport } from '../rules/subsystems-import';
import { type NoteLine, type Word, noteGroups, parsedExport } from './subsystems-notes';
import { type CreatedDesign, createDesignJournal } from './design';
import { format, localize } from './i18n';
import { PAGE_TYPES } from './page-types';
import { schemaErrorMessage } from './schema-messages';

/** `common/constants.mjs` `JOURNAL_ENTRY_PAGE_FORMATS.HTML`: a text page whose content is HTML. */
const HTML_FORMAT = 1;

/** Source text comes from another module's file: Foundry's own escape makes it safe in the notes page. */
const escapeHTML = (value: string): string => foundry.utils.escapeHTML(value);

function wordOf(word: Word): string {
    if ('key' in word) return localize(word.key);
    if ('keys' in word) return word.keys.map((key) => localize(key)).join(', ');
    return String(word.text);
}

/** One note as a line of text: the element it is about, then what the converter says about it. */
export function noteText({ code, element, words }: NoteLine): string {
    const line = format(
        `Import.Note.${code}`,
        Object.fromEntries(Object.entries(words).map(([k, w]) => [k, wordOf(w)])),
    );
    return element === undefined ? line : `${element}: ${line}`;
}

/** What the converter said about the event, as the notes page's HTML. Source text is escaped. */
function notesHtml(infiltration: ConvertedInfiltration): string {
    const sections = notesBySection(infiltration).map(
        ({ heading, groups }) =>
            `<h2>${escapeHTML(heading)}</h2>${groups
                .map(
                    ({ title, lines }) =>
                        `<h3>${escapeHTML(title)}</h3><ul>${lines.map((line) => `<li>${escapeHTML(line)}</li>`).join('')}</ul>`,
                )
                .join('')}`,
    );
    const body = sections.length > 0 ? sections.join('') : `<p>${escapeHTML(localize('Import.NoNotes'))}</p>`;
    return `<p>${escapeHTML(localize('Import.NotesIntro'))}</p>${body}`;
}

/** A section of notes, as the dialog and the notes page show them: a heading, then each kind's title and lines. */
interface NoteSection {
    heading: string;
    changesPlay: boolean;
    groups: { title: string; lines: string[] }[];
}

/**
 * An event's notes in two sections, each left out when empty: those that change what happens at the table, marked
 * so, first; then what was left out or renamed.
 */
export function notesBySection({ design, notes }: Pick<ConvertedInfiltration, 'design' | 'notes'>): NoteSection[] {
    const groups = noteGroups(design, notes);
    const section = (changesPlay: boolean, heading: string): NoteSection[] => {
        const inSection = groups.filter((group) => group.changesPlay === changesPlay);
        if (inSection.length === 0) return [];
        const worded = inSection.map(({ code, lines }) => ({
            title: localize(`Import.NoteTitle.${code}`),
            lines: lines.map(noteText),
        }));
        return [{ heading: localize(heading), changesPlay, groups: worded }];
    };
    return [...section(true, 'Import.ChangesPlay'), ...section(false, 'Import.Other')];
}

/** An export read and converted: its events, or why it is not one, each problem worded. */
type ExportReading =
    { ok: true; infiltrations: ConvertedInfiltration[] } | { ok: false; errors: { code: string; message: string }[] };

/**
 * Reads an export, given as its text or as parsed JSON: the one way the dialog and the API read one. Text that is
 * not JSON never reaches the converter; `notJson` is the caller's own wording for it.
 */
export function readExport(input: unknown, notJson: string): ExportReading {
    const parsed = typeof input === 'string' ? parsedExport(input) : { ok: true as const, raw: input };
    if (!parsed.ok) return { ok: false, errors: [{ code: 'notJson', message: notJson }] };
    const conversion = convertSubsystemsExport(parsed.raw);
    return conversion.ok ? conversion : { ok: false, errors: wordedConversionErrors(conversion.errors) };
}

/** The converter's errors, each with its message: what the dialog shows and what the API returns. */
export function wordedConversionErrors(errors: ConversionError[]): (ConversionError & { message: string })[] {
    const messages = conversionErrorMessages(errors);
    return errors.map((error, index) => ({ ...error, message: messages[index] }));
}

/** The journal Foundry imports for one event: its design page, and its notes beside it. Exported for its test. */
export const journalOf = (infiltration: ConvertedInfiltration) => ({
    name: infiltration.name,
    pages: [
        { name: localize('Api.DesignPageName'), type: PAGE_TYPES.design, system: infiltration.design },
        {
            name: localize('Import.NotesPageName'),
            type: 'text',
            text: { content: notesHtml(infiltration), format: HTML_FORMAT },
        },
    ],
});

export type ImportedEvent =
    | { sourceId: string; name: string; ok: true; journalId: string }
    | { sourceId: string; name: string; ok: false; errors: string[] };

/** Creates one design journal for each event, one after another, and says how each went. */
export async function importInfiltrations(
    infiltrations: ConvertedInfiltration[],
    folder?: string,
): Promise<ImportedEvent[]> {
    const imported: ImportedEvent[] = [];
    for (const infiltration of infiltrations) {
        const { sourceId, name } = infiltration;
        const created = await createDesignJournal(journalOf(infiltration), folder).catch(
            (error: unknown): CreatedDesign | { ok: false; problem: 'thrown'; message: string } => ({
                ok: false,
                problem: 'thrown',
                message: error instanceof Error ? error.message : String(error),
            }),
        );
        imported.push(
            created.ok
                ? { sourceId, name, ok: true, journalId: created.entry.id }
                : { sourceId, name, ok: false, errors: failureOf(created) },
        );
    }
    return imported;
}

/** Why one event's journal is not there, worded for what happened. */
function failureOf(
    failure: Exclude<CreatedDesign, { ok: true }> | { ok: false; problem: 'thrown'; message: string },
): string[] {
    if (failure.problem === 'thrown') return [format('Import.Failure.thrown', { message: failure.message })];
    if (failure.problem === 'invalid') return failure.errors.map(schemaErrorMessage);
    return [localize(`Import.Failure.${failure.problem}`)];
}

/** Why an export could not be converted, one line each. */
export function conversionErrorMessages(errors: ConversionError[]): string[] {
    return errors.map((error) => {
        if (error.code === 'noInfiltrations') return localize('Import.Error.noInfiltrations');
        if (error.code === 'designInvalid') {
            const nested = (error.data.errors ?? []) as Parameters<typeof schemaErrorMessage>[0][];
            return format('Import.Error.designInvalid', {
                event: String(error.path[1] ?? ''),
                errors: nested.map(schemaErrorMessage).join('; '),
            });
        }
        return schemaErrorMessage(error);
    });
}
