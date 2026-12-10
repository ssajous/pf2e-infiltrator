import { beginInfiltration } from './commands';
import { RUN_SCHEMA_VERSION } from '../rules/migrations';
import type { Design } from '../rules/schema/design';
import type { Run } from '../rules/schema/run';
import { format, localize } from './i18n';
import { PAGE_TYPES } from './page-types';
import { mayWrite } from './permissions';
import { designIdOfRun, runPageOf } from './run-store';
import { setActiveRun } from './settings';

type JournalEntry = foundry.documents.JournalEntry;

const { NONE, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;

/**
 * The new run journal's name: the design's, and the run's number when the design already has runs, so that two runs
 * of one design read apart in the sidebar.
 */
function runJournalName(designEntry: JournalEntry): string {
    const earlier = game.journal.filter((entry) => designIdOfRun(entry) === designEntry.id).length;
    return earlier === 0
        ? format('Run.JournalName', { design: designEntry.name })
        : format('Run.JournalNameNumbered', { design: designEntry.name, number: earlier + 1 });
}

/** A new run of the design, with an empty log. */
function newRun(designEntry: JournalEntry): Run {
    return {
        schemaVersion: RUN_SCHEMA_VERSION,
        designId: designEntry.id,
        partyId: game.actors.party?.id ?? null,
        hasActed: [],
        log: {},
    };
}

/** A run of this design opens in the preparation phase: the design has preparation activities (spec section 7). */
export const opensInPreparation = (design: Design): boolean => design.preparation.activities.length > 0;

/**
 * A run whose infiltration begins at once, with the start option chosen if the design offers any. For a design
 * with no preparation activities. The start goes through the store like every other event, so it records what it
 * grants and posts its cards.
 */
export async function startRun(designEntry: JournalEntry, startOption?: string): Promise<JournalEntry | undefined> {
    const entry = await createRun(designEntry);
    const runPage = entry && runPageOf(entry);
    if (runPage) await beginInfiltration(runPage, startOption);
    return entry;
}

/**
 * A run that opens in the preparation phase (spec section 7): the start option is chosen when the GM locks
 * preparation, since preparation can change it.
 */
export const openPreparation = (designEntry: JournalEntry): Promise<JournalEntry | undefined> => createRun(designEntry);

/**
 * Creates the run journal (spec section 5): the entry is visible to players, the run page inside it is not, and
 * each card page joins it hidden until the GM shows it. The new run becomes the active run.
 */
async function createRun(designEntry: JournalEntry): Promise<JournalEntry | undefined> {
    if (!mayWrite()) return undefined;
    const entry = await foundry.documents.JournalEntry.implementation.create({
        name: runJournalName(designEntry),
        folder: designEntry.folder?.id ?? null,
        ownership: { default: OBSERVER },
        pages: [
            {
                name: localize('Run.PageName'),
                type: PAGE_TYPES.run,
                ownership: { default: NONE },
                system: newRun(designEntry),
            },
        ],
    });
    if (entry) await setActiveRun(entry.id);
    return entry;
}
