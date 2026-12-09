import type { Design } from '../rules/schema/design';
import type { SchemaError } from '../rules/schema/errors';
import { DesignPageModel } from './data-models';
import { PAGE_TYPES } from './page-types';

type JournalEntry = foundry.documents.JournalEntry;

export type DesignProblem = 'journalMissing' | 'pageMissing' | 'invalid';

export type DesignReading =
    { ok: true; design: Design; entry: JournalEntry } | { ok: false; problem: DesignProblem; errors?: SchemaError[] };

/** The design page of a journal. Found by type every time: a re-import replaces the pages with new ones. */
export function designModelOf(entry: JournalEntry): DesignPageModel | undefined {
    const page = entry.pages.find(({ type }) => type === PAGE_TYPES.design);
    return page?.system instanceof DesignPageModel ? page.system : undefined;
}

export function isDesignJournal(entry: JournalEntry): boolean {
    return designModelOf(entry) !== undefined;
}

export function readDesignOf(entry: JournalEntry): DesignReading {
    const model = designModelOf(entry);
    if (!model) return { ok: false, problem: 'pageMissing' };
    const parsed = model.parsed;
    return parsed.ok
        ? { ok: true, design: parsed.design, entry }
        : { ok: false, problem: 'invalid', errors: parsed.errors };
}

/** The design a run plays, read from the design journal by its id. */
export function readDesign(designId: string): DesignReading {
    const entry = game.journal.get(designId);
    return entry ? readDesignOf(entry) : { ok: false, problem: 'journalMissing' };
}
