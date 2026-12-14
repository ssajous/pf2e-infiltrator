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
