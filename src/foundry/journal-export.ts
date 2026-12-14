/**
 * A journal as Foundry exports one (spec section 12): a name and pages, one of them a design page, and whatever else
 * Foundry wrote (`_stats`, `flags`, `categories`), which an import takes as it is.
 */
export interface DesignJournalExport {
    name: string;
    pages: Record<string, unknown>[];
    [field: string]: unknown;
}

/** The names a design journal gets when its source gives none. Foundry refuses a blank page name. */
export interface DefaultNames {
    journal: string;
    page: string;
    designPageType: string;
}

/**
 * A design object (a design page's `system`) or a whole exported journal, as the journal to import and the design in
 * it. An exported journal is passed on as Foundry's own Import Data takes it (`_stats`, `flags`, `categories`
 * included); a journal or page with no name gets the default one.
 */
export function designSource(source: object, names: DefaultNames): { journal: DesignJournalExport; design: unknown } {
    if ('pages' in source && Array.isArray(source.pages)) {
        const pages = source.pages.map((page: Record<string, unknown>) =>
            typeof page?.name === 'string' && page.name !== '' ? page : { ...page, name: names.page },
        );
        const design = pages.find((page: Record<string, unknown>) => page?.type === names.designPageType)?.system;
        const name = 'name' in source && typeof source.name === 'string' && source.name ? source.name : names.journal;
        return { journal: { ...source, name, pages }, design };
    }
    return {
        journal: { name: names.journal, pages: [{ name: names.page, type: names.designPageType, system: source }] },
        design: source,
    };
}

export type DesignFileReading =
    { ok: true; journal: DesignJournalExport } | { ok: false; problem: 'notJson' | 'notDesignFile' };

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const hasDesignPage = (file: Record<string, unknown>, designPageType: string): boolean =>
    Array.isArray(file.pages) && file.pages.some((page: unknown) => isRecord(page) && page.type === designPageType);

/**
 * Reads pasted or chosen text as a design file: the journal to import, named where the file names nothing, or why it
 * is not one. Whether its design fits the schema is not asked here: such a file still imports (docs/format.md,
 * "Importing a design").
 */
export function readDesignFile(text: string, names: DefaultNames): DesignFileReading {
    let file: unknown;
    try {
        file = JSON.parse(text);
    } catch {
        return { ok: false, problem: 'notJson' };
    }
    if (!isRecord(file) || !hasDesignPage(file, names.designPageType)) return { ok: false, problem: 'notDesignFile' };
    return { ok: true, journal: designSource(file, names).journal };
}
