import { saveToLibrary } from '../rules/edge-points';
import type { Design } from '../rules/schema/design';
import type { EdgePoint } from '../rules/schema/edge-points';
import type { SchemaError } from '../rules/schema/errors';
import { DesignPageModel } from './data-models';
import { PAGE_TYPES } from './page-types';
import { mayWrite } from './permissions';
import { keyedQueue } from './write-queue';

type JournalEntry = foundry.documents.JournalEntry;

export type DesignProblem = 'journalMissing' | 'pageMissing' | 'invalid';

export type DesignReading =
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

export function readDesignOf(entry: JournalEntry): DesignReading {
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

/** The design a run plays, read from the design journal by its id. */
export function readDesign(designId: string): DesignReading {
    const entry = game.journal.get(designId);
    return entry ? readDesignOf(entry) : { ok: false, problem: 'journalMissing' };
}
