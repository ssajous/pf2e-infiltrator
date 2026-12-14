// A design file as the Import Design dialog takes it: the text of a journal Foundry exported, with a design page.

import { type DefaultNames, type DesignJournalExport, designSource } from './journal-export';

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
