import { saveToLibrary } from '../rules/edge-points';
import type { Design } from '../rules/schema/design';
import type { EdgePoint } from '../rules/schema/edge-points';
import type { SchemaError } from '../rules/schema/errors';
import { DesignPageModel } from './data-models';
import { PAGE_TYPES } from './page-types';
import type { DesignJournalExport } from './journal-export';
import { mayWrite } from './permissions';
import { keyedQueue } from './write-queue';

type JournalEntry = foundry.documents.JournalEntry;

export type DesignProblem = 'journalMissing' | 'pageMissing' | 'invalid';

type DesignReading =
    { ok: true; design: Design; entry: JournalEntry } | { ok: false; problem: DesignProblem; errors?: SchemaError[] };

/** The design page of a journal. Found by type every time: a re-import replaces the pages with new ones. */
function designModelOf(entry: JournalEntry): DesignPageModel | undefined {
    const page = entry.pages.find(({ type }) => type === PAGE_TYPES.design);
    return page?.system instanceof DesignPageModel ? page.system : undefined;
}

export function isDesignJournal(entry: JournalEntry): boolean {
    return designModelOf(entry) !== undefined;
}

function readModel(model: DesignPageModel | undefined, entry: JournalEntry): DesignReading {
    if (!model) return { ok: false, problem: 'pageMissing' };
    const parsed = model.parsed;
    return parsed.ok
        ? { ok: true, design: parsed.design, entry }
        : { ok: false, problem: 'invalid', errors: parsed.errors };
}

function readDesignOf(entry: JournalEntry): DesignReading {
    return readModel(designModelOf(entry), entry);
}

/** The design on one design page, for its own sheet. */
export function readDesignPage(page: foundry.documents.JournalEntryPage): DesignReading {
    const model = page.system instanceof DesignPageModel ? page.system : undefined;
    return page.parent ? readModel(model, page.parent) : { ok: false, problem: 'journalMissing' };
}

/**
 * Writes an Edge Point to the design's library, on the design page, and gives the id of the new entry. A re-import
 * replaces the design, so the entry lasts only if the author also adds it to the source file (spec section 10).
 */
export async function saveEdgePointToLibrary(entry: JournalEntry, edgePoint: EdgePoint): Promise<string | undefined> {
    if (!mayWrite()) return undefined;
    const page = entry.pages.find(({ type }) => type === PAGE_TYPES.design);
    if (!page) return undefined;
    // Read and write inside the queue, so that two quick saves each add their entry to what the other left.
    return designWrites(page.uuid, async () => {
        const reading = readDesignOf(entry);
        if (!reading.ok) return undefined;
        const { design, id } = saveToLibrary(reading.design, edgePoint);
        const updated = await page.update({ 'system.edgeLibrary': design.edgeLibrary });
        return updated ? id : undefined;
    });
}

/**
 * Every write that reads the design page and changes it, keyed by the page, so that each one starts from what the
 * one before it left: the library saves of the GM view and the editor's edits.
 */
export const designWrites = keyedQueue();

/**
 * A new design journal, or why there is none: the user may not write (`notPermitted`), Foundry made no stub
 * (`notCreated`), Foundry's own check refused the design page the source has (`pageRefused`, the console says why),
 * or the import left a journal this module cannot read, for the schema errors of its design (`invalid`) or for want
 * of a design page in the source (`pageMissing`).
 */
export type CreatedDesign =
    | { ok: true; entry: JournalEntry }
    | { ok: false; problem: 'notPermitted' | 'notCreated' | 'pageRefused' }
    | { ok: false; problem: Exclude<DesignProblem, 'journalMissing'>; errors: SchemaError[] };

/**
 * A new design journal made from an exported one with Foundry's own import, onto a stub entry, as a GM does it from
 * the sidebar. A stub whose design does not read after the import (Foundry dropped or kept a page this module cannot
 * read) is removed, as is one whose import fails, which rejects with Foundry's error.
 */
export async function createDesignJournal(source: DesignJournalExport, folder?: string): Promise<CreatedDesign> {
    if (!mayWrite()) return { ok: false, problem: 'notPermitted' };
    const stub = await foundry.documents.JournalEntry.implementation.create({
        name: source.name,
        folder: folder ?? null,
    });
    if (!stub) return { ok: false, problem: 'notCreated' };
    try {
        await stub.importFromJSON(JSON.stringify(source));
    } catch (error) {
        await stub.delete();
        throw error;
    }
    const entry = game.journal.get(stub.id) ?? stub;
    const reading = readDesignOf(entry);
    if (reading.ok) return { ok: true, entry };
    await entry.delete();
    // The stub exists, so its journal cannot be missing: a design that does not read is invalid or has no page. With
    // no page although the source has one, Foundry's client-side check refused it while importing.
    if (reading.problem === 'invalid') return { ok: false, problem: 'invalid', errors: reading.errors ?? [] };
    if (source.pages.some(({ type }) => type === PAGE_TYPES.design)) return { ok: false, problem: 'pageRefused' };
    return { ok: false, problem: 'pageMissing', errors: [] };
}

/** The design a run plays, read from the design journal by its id. */
export function readDesign(designId: string): DesignReading {
    const entry = game.journal.get(designId);
    return entry ? readDesignOf(entry) : { ok: false, problem: 'journalMissing' };
}
