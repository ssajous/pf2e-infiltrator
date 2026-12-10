import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversionErrorMessages, journalOf, noteText } from '../../src/foundry/subsystems-import';
import { convertSubsystemsExport } from '../../src/rules/subsystems-import';
import { NOTE_CODES, noteGroups, parsedExport } from '../../src/foundry/subsystems-notes';
import { language, stubLanguage } from '../ui/language-stub';

// The journal import needs Foundry; the parts tested here do not.
vi.mock('../../src/foundry/design', () => ({ createDesignJournal: vi.fn() }));

const fixture = JSON.parse(
    readFileSync(new URL('../rules/fixtures/pf2e-subsystems-export.json', import.meta.url), 'utf8'),
);
const conversion = convertSubsystemsExport(fixture);
if (!conversion.ok) throw new Error('the fixture converts');
const [event] = conversion.infiltrations;
const strings = language.PF2EInfiltrator.Import;

describe('the notes the import shows', () => {
    it('come grouped by kind, an inferred Edge Point, a hidden obstacle and the failure point first', () => {
        const codes = noteGroups(event.design, event.notes).map(({ code }) => code);
        const first = ['edgePointGrantInferred', 'obstacleHidden', 'failAtFromHighestBreakpoint'].filter((code) =>
            codes.includes(code as never),
        );
        expect(codes.slice(0, first.length)).toEqual(first);
        const groups = noteGroups(event.design, event.notes);
        const firstOther = groups.findIndex(({ changesPlay }) => !changesPlay);
        expect(groups.slice(firstOther).every(({ changesPlay }) => !changesPlay)).toBe(true);
    });

    it('put an Edge Point assumed from the shown degree before one GM Core gives', () => {
        const grants = noteGroups(event.design, event.notes).find(({ code }) => code === 'edgePointGrantInferred');
        const bases = grants?.lines.map(({ words }) => ('key' in words.basis ? words.basis.key : ''));
        expect(bases).toEqual(
            [...(bases ?? [])].sort((a, b) => Number(a.endsWith('coreActivity')) - Number(b.endsWith('coreActivity'))),
        );
    });

    it('name the element a note is about', () => {
        const lines = noteGroups(event.design, event.notes).flatMap(({ lines }) => lines);
        const names = new Set(
            [event.design.obstacles, event.design.complications, event.design.preparation.activities]
                .flat()
                .map(({ name }) => name),
        );
        expect(lines.some(({ element }) => element !== undefined && names.has(element))).toBe(true);
    });
});

describe('the import strings', () => {
    it('word and title every note code', () => {
        expect(NOTE_CODES.filter((code) => typeof strings.Note[code] !== 'string')).toEqual([]);
        expect(NOTE_CODES.filter((code) => typeof strings.NoteTitle[code] !== 'string')).toEqual([]);
    });
});

/** Foundry's `escapeHTML` (`common/utils/helpers.mjs:1620`) handles the same five characters. */
const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;' };
function stubFoundry(): void {
    stubLanguage();
    vi.stubGlobal('foundry', {
        utils: { escapeHTML: (value: unknown) => String(value).replace(/[&<>"']/g, (c) => ENTITIES[c]) },
    });
}

describe('the journal an import creates, and its errors', () => {
    beforeEach(stubFoundry);
    afterEach(() => vi.unstubAllGlobals());

    it('has the design page and an escaped notes page, with every placeholder filled', () => {
        const journal = journalOf(event);
        expect(journal.name).toBe(event.name);
        expect(journal.pages.map(({ type }) => type)).toEqual(['pf2e-infiltrator.design', 'text']);
        const html = (journal.pages[1] as { text: { content: string } }).text.content;
        expect(html).not.toMatch(/{\w+}/);
        // The fixture's free trigger text holds & and <>, which must reach the page escaped.
        expect(html).not.toMatch(/<(?!\/?(p|h2|ul|li)>)/);
        const lines = noteGroups(event.design, event.notes).flatMap(({ lines }) => lines.map(noteText));
        expect(lines.every((line) => !/{\w+}/.test(line))).toBe(true);
    });

    it('words a file that is not an export, and one with no infiltration', () => {
        const notExport = convertSubsystemsExport({ hello: 1 });
        if (notExport.ok) expect.fail();
        expect(conversionErrorMessages(notExport.errors).length).toBeGreaterThan(0);
        const empty = convertSubsystemsExport({ influence: {}, chase: {}, research: {}, infiltration: {} });
        if (empty.ok) expect.fail();
        expect(conversionErrorMessages(empty.errors)).toEqual([strings.Error.noInfiltrations]);
    });
});

describe('reading pasted text', () => {
    it('reads JSON and refuses what is not', () => {
        expect(parsedExport('{"a":1}')).toEqual({ ok: true, raw: { a: 1 } });
        expect(parsedExport('not json')).toEqual({ ok: false });
    });
});
