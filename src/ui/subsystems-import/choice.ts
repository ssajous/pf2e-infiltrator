// Which events of a read export the GM has chosen, and which are already imported: the import dialog's state, kept
// pure so a partial failure can never tick an event that already has its journal.

export interface ImportChoice {
    /** Source ids the GM has ticked. */
    chosen: ReadonlySet<string>;
    /** Source ids already imported in this dialog, with the name of the journal each became. */
    imported: ReadonlyMap<string, string>;
}

/** Every event of a fresh read is ticked, and none is imported yet. */
export const freshChoice = (sourceIds: string[]): ImportChoice => ({
    chosen: new Set(sourceIds),
    imported: new Map(),
});

/**
 * A read, or a read again, of an export: every event it holds is ticked except those this dialog already imported,
 * which stay imported and unticked, so reading the file again never makes their journals a second time.
 */
export const reread = (choice: ImportChoice, sourceIds: string[]): ImportChoice => ({
    imported: choice.imported,
    chosen: new Set(sourceIds.filter((id) => !choice.imported.has(id))),
});

/** The GM ticks or unticks an event. An imported event cannot be ticked again. */
export function toggled(choice: ImportChoice, sourceId: string, ticked: boolean): ImportChoice {
    const chosen = new Set(choice.chosen);
    if (ticked && !choice.imported.has(sourceId)) chosen.add(sourceId);
    else chosen.delete(sourceId);
    return { ...choice, chosen };
}

/** The events Import creates: those ticked and not already imported. */
export const toImport = <Event extends { sourceId: string }>(found: Event[], choice: ImportChoice): Event[] =>
    found.filter(({ sourceId }) => choice.chosen.has(sourceId) && !choice.imported.has(sourceId));

/** How one event's import went. */
export interface ImportResult {
    sourceId: string;
    name: string;
    ok: boolean;
}

/**
 * After an import: the events that succeeded are imported and stay unticked, and only those that failed stay ticked,
 * so that pressing Import again retries them alone.
 */
export function afterImport(choice: ImportChoice, results: ImportResult[]): ImportChoice {
    const imported = new Map(choice.imported);
    for (const { sourceId, name, ok } of results) if (ok) imported.set(sourceId, name);
    return { imported, chosen: new Set(results.filter(({ ok }) => !ok).map(({ sourceId }) => sourceId)) };
}
