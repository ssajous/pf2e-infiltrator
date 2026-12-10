import { startEvent } from '../rules/events';
import { RUN_SCHEMA_VERSION } from '../rules/migrations';
import type { Log, Run } from '../rules/schema/run';
import { format, localize } from './i18n';
import { PAGE_TYPES } from './page-types';
import { mayWrite } from './permissions';
import { stampFor } from './run-store';
import { setActiveRun } from './settings';

type JournalEntry = foundry.documents.JournalEntry;

const { NONE, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;

/** A new run of the design, with what its log begins with. */
function newRun(designEntry: JournalEntry, log: Log): Run {
    return {
        schemaVersion: RUN_SCHEMA_VERSION,
        designId: designEntry.id,
        partyId: game.actors.party?.id ?? null,
        hasActed: [],
        log,
    };
}

/**
 * A run whose infiltration begins at once, with the start option chosen if the design offers any. For a design
 * with no preparation activities.
 */
export function startRun(designEntry: JournalEntry, startOption?: string): Promise<JournalEntry | undefined> {
    const start = startEvent(stampFor({}), startOption);
    return createRun(designEntry, { [start.id]: start });
}

/**
 * A run that opens in the preparation phase (spec section 7): the start option is chosen when the GM locks
 * preparation, since preparation can change it.
 */
export function openPreparation(designEntry: JournalEntry): Promise<JournalEntry | undefined> {
    return createRun(designEntry, {});
}

/**
 * Creates the run journal (spec section 5): the entry is visible to players, the run page inside it is not, and
 * each card page joins it hidden until the GM shows it. The new run becomes the active run.
 */
async function createRun(designEntry: JournalEntry, log: Log): Promise<JournalEntry | undefined> {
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
                system: newRun(designEntry, log),
            },
        ],
    });
    if (entry) await setActiveRun(entry.id);
    return entry;
}
