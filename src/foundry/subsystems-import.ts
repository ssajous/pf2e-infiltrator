// Imports converted PF2e Subsystems events as design journals: the import dialog and the macro API both call this.
// Each event becomes one new journal made with Foundry's own `importFromJSON` on a stub (`createDesignJournal`), with
// the converter's notes kept on a plain text page beside the design page. Nothing is read from or written to the other
// module's settings.
import type { ConversionError, ConvertedInfiltration } from '../rules/subsystems-import';
import { type NoteLine, type Word, noteGroups } from './subsystems-notes';
import { createDesignJournal } from './design';
import { format, localize } from './i18n';
import { PAGE_TYPES } from './page-types';
import { schemaErrorMessage } from './schema-messages';

/** `common/constants.mjs` `JOURNAL_ENTRY_PAGE_FORMATS.HTML`: a text page whose content is HTML. */
const HTML_FORMAT = 1;

/** Source text comes from another module's file: Foundry's own escape makes it safe in the notes page. */
const escapeHTML = (value: string): string => foundry.utils.escapeHTML(value);

const wordOf = (word: Word): string => ('key' in word ? localize(word.key) : String(word.text));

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
    const groups = noteGroups(infiltration.design, infiltration.notes);
    const sections = groups.map(
        ({ code, lines }) =>
            `<h2>${escapeHTML(localize(`Import.NoteTitle.${code}`))}</h2><ul>${lines
                .map((line) => `<li>${escapeHTML(noteText(line))}</li>`)
                .join('')}</ul>`,
    );
    const body = sections.length > 0 ? sections.join('') : `<p>${escapeHTML(localize('Import.NoNotes'))}</p>`;
    return `<p>${escapeHTML(localize('Import.NotesIntro'))}</p>${body}`;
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
        const created = await createDesignJournal(journalOf(infiltration), folder).catch((error: unknown) => ({
            ok: false as const,
            errors: [],
            thrown: error instanceof Error ? error.message : String(error),
        }));
        if (created?.ok) imported.push({ sourceId, name, ok: true, journalId: created.entry.id });
        else {
            const errors = !created
                ? [localize('Import.NotPermitted')]
                : 'thrown' in created
                  ? [created.thrown]
                  : created.errors.length > 0
                    ? created.errors.map(schemaErrorMessage)
                    : [localize('Api.Error.designPageMissing')];
            imported.push({ sourceId, name, ok: false, errors });
        }
    }
    return imported;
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
