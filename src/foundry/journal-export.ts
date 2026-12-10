/**
 * A journal as Foundry exports one (spec section 12): a name and pages, one of them a design page, and whatever else
 * Foundry wrote (`_stats`, `flags`, `categories`), which an import takes as it is.
 */
export interface DesignJournalExport {
    name: string;
    pages: Record<string, unknown>[];
    [field: string]: unknown;
}
