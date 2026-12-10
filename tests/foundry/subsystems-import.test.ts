import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    conversionErrorMessages,
    importInfiltrations,
    journalOf,
    notesBySection,
    noteText,
    readExport,
    wordedConversionErrors,
} from '../../src/foundry/subsystems-import';
import { convertSubsystemsExport } from '../../src/rules/subsystems-import';
import { NOTE_CODES, NOTE_WORD_KEYS, noteGroups, parsedExport } from '../../src/foundry/subsystems-notes';
import { language, stubLanguage } from '../ui/language-stub';

// The journal import needs Foundry; the parts tested here do not.
const { createDesignJournal } = vi.hoisted(() => ({ createDesignJournal: vi.fn() }));
vi.mock('../../src/foundry/design', () => ({ createDesignJournal }));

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
    it('have every key a note looks up beyond its own line', () => {
        const keys = [
            ...Object.values(NOTE_WORD_KEYS.grantBasis),
            ...Object.values(NOTE_WORD_KEYS.grantKind),
            ...Object.values(NOTE_WORD_KEYS.field),
            NOTE_WORD_KEYS.none,
        ];
        const lookUp = (key: string) =>
            key
                .split('.')
                .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], language.PF2EInfiltrator);
        expect(keys.filter((key) => typeof lookUp(key) !== 'string')).toEqual([]);
    });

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
        expect(html).not.toMatch(/<(?!\/?(p|h2|h3|ul|li)>)/);
        const lines = noteGroups(event.design, event.notes).flatMap(({ lines }) => lines.map(noteText));
        expect(lines.every((line) => !/{\w+}/.test(line))).toBe(true);
    });

    it('words the degrees of a complication without a check by their names', () => {
        const [group] = noteGroups(event.design, [
            { code: 'resultsWithoutCheck', elementId: 'nowhere', data: { degrees: ['success', 'criticalFailure'] } },
        ]);
        expect(noteText(group.lines[0])).toContain('Success, Critical failure');
    });

    it('gives every converter error its message, for the API as for the dialog', () => {
        const notExport = convertSubsystemsExport({ hello: 1 });
        if (notExport.ok) expect.fail();
        expect(wordedConversionErrors(notExport.errors).every(({ message }) => message.length > 0)).toBe(true);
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

describe('importing the events', () => {
    beforeEach(stubFoundry);
    afterEach(() => {
        vi.unstubAllGlobals();
        createDesignJournal.mockReset();
    });

    it('says, for each event, the journal it became or why it did not, worded for what happened', async () => {
        const outcomes = [
            { ok: true, entry: { id: 'j1' } },
            { ok: false, problem: 'notPermitted' },
            { ok: false, problem: 'notCreated' },
            { ok: false, problem: 'pageMissing', errors: [] },
            {
                ok: false,
                problem: 'invalid',
                errors: [{ path: ['awareness', 'failAt'], code: 'invalid_type', data: {} }],
            },
        ];
        for (const outcome of outcomes) createDesignJournal.mockResolvedValueOnce(outcome);
        createDesignJournal.mockRejectedValueOnce(new Error('the server said no'));
        const imported = await importInfiltrations(Array(outcomes.length + 1).fill(event));
        expect(imported[0]).toMatchObject({ ok: true, journalId: 'j1', sourceId: event.sourceId });
        expect(imported.slice(1).map((result) => (result.ok ? [] : result.errors))).toEqual([
            [strings.Failure.notPermitted],
            [strings.Failure.notCreated],
            [strings.Failure.pageMissing],
            ['The value at awareness.failAt is not valid (invalid_type)'],
            ['Foundry could not import it: the server said no'],
        ]);
    });
});

describe('reading an export, for the dialog and the API alike', () => {
    beforeEach(stubFoundry);
    afterEach(() => vi.unstubAllGlobals());

    it('reads text or parsed JSON, and words text that is not JSON as the caller asks', () => {
        expect(readExport(JSON.stringify(fixture), 'no').ok).toBe(true);
        expect(readExport(fixture, 'no').ok).toBe(true);
        expect(readExport('not json', 'Not JSON, says the caller')).toEqual({
            ok: false,
            errors: [{ code: 'notJson', message: 'Not JSON, says the caller' }],
        });
        const notExport = readExport({ hello: 1 }, 'no');
        expect(notExport.ok === false && notExport.errors.every(({ message }) => message.length > 0)).toBe(true);
    });

    it('shows the notes that change play first, under their own heading, and the rest under another', () => {
        const sections = notesBySection(event);
        expect(sections.map(({ heading, changesPlay }) => [heading, changesPlay])).toEqual([
            [strings.ChangesPlay, true],
            [strings.Other, false],
        ]);
    });
});
