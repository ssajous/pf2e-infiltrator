import { startEvent } from '../rules/events';
import { RUN_SCHEMA_VERSION } from '../rules/migrations';
import type { Run } from '../rules/schema/run';
import { format, localize } from './i18n';
import { PAGE_TYPES } from './page-types';
import { mayWrite } from './permissions';
import { stampFor } from './run-store';
import { setActiveRun } from './settings';

type JournalEntry = foundry.documents.JournalEntry;

const { NONE, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;

/** A new run of the design, begun with the start option chosen, if the design offers any. */
function newRun(designEntry: JournalEntry, startOption: string | undefined): Run {
    const start = startEvent(stampFor({}), startOption);
    return {
        schemaVersion: RUN_SCHEMA_VERSION,
        designId: designEntry.id,
        partyId: game.actors.party?.id ?? null,
        hasActed: [],
        log: { [start.id]: start },
    };
}

/**
 * Creates the run journal (spec section 5): the entry is visible to players, the run page inside it is not, and
 * each card page joins it hidden until the GM shows it. The new run becomes the active run.
 */
export async function startRun(designEntry: JournalEntry, startOption?: string): Promise<JournalEntry | undefined> {
    if (!mayWrite()) return undefined;
    const entry = await foundry.documents.JournalEntry.implementation.create({
        name: format('Run.JournalName', { design: designEntry.name }),
        folder: designEntry.folder?.id ?? null,
        ownership: { default: OBSERVER },
        pages: [
            {
                name: localize('Run.PageName'),
                type: PAGE_TYPES.run,
                ownership: { default: NONE },
                system: newRun(designEntry, startOption),
            },
        ],
    });
    if (entry) await setActiveRun(entry.id);
    return entry;
}
