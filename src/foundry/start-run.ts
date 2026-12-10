import { beginInfiltration } from './commands';
import { RUN_SCHEMA_VERSION } from '../rules/migrations';
import type { Run } from '../rules/schema/run';
import { format, localize } from './i18n';
import { PAGE_TYPES } from './page-types';
import { mayWrite } from './permissions';
import { freeName } from './run-names';
import { runPageOf } from './run-store';
import { activeRunId, setActiveRun } from './settings';

type JournalEntry = foundry.documents.JournalEntry;

const { NONE, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;

/** The new run journal's name: the design's, numbered past any journal that has it (`freeName`). */
function runJournalName(designEntry: JournalEntry): string {
    const design = designEntry.name;
    const taken = new Set(game.journal.map(({ name }) => name));
    const numbered = (number: string) => format('Run.JournalNameNumbered', { design, number });
    return freeName(format('Run.JournalName', { design }), numbered, taken);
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

/**
 * A run whose infiltration begins at once, with the start option chosen if the design offers any. For a design
 * with no preparation activities. The start goes through the store like every other event, so it records what it
 * grants and posts its cards.
 */
export const startRun = (designEntry: JournalEntry, startOption?: string): Promise<JournalEntry | undefined> =>
    whileStarting(designEntry, () => createAndBegin(designEntry, startOption));

async function createAndBegin(designEntry: JournalEntry, startOption?: string): Promise<JournalEntry | undefined> {
    const previous = activeRunId();
    const entry = await createRun(designEntry);
    const runPage = entry && runPageOf(entry);
    if (!entry || !runPage) return undefined;
    if (await beginInfiltration(runPage, startOption)) return entry;
    // A run whose start did not land is no run: it goes, and the active run is what it was.
    await entry.delete();
    await setActiveRun(previous);
    return undefined;
}

/**
 * A run that opens in the preparation phase (spec section 7): the start option is chosen when the GM locks
 * preparation, since preparation can change it.
 */
export const openPreparation = (designEntry: JournalEntry): Promise<JournalEntry | undefined> =>
    whileStarting(designEntry, () => createRun(designEntry));

/** Designs whose run is being started: a second Start run on one of them (a double click) does nothing. */
const starting = new Set<string>();

/**
 * Runs a start of a design, held for the whole of it (the journal made, and for a run without preparation the start
 * landed), so a second click anywhere in that time makes no second run.
 */
async function whileStarting(
    designEntry: JournalEntry,
    start: () => Promise<JournalEntry | undefined>,
): Promise<JournalEntry | undefined> {
    if (!mayWrite() || starting.has(designEntry.id)) return undefined;
    starting.add(designEntry.id);
    try {
        return await start();
    } finally {
        starting.delete(designEntry.id);
    }
}

/**
 * Creates the run journal (spec section 5): the entry is visible to players, the run page inside it is not, and
 * each card page joins it hidden until the GM shows it. The new run becomes the active run.
 */
async function createRun(designEntry: JournalEntry): Promise<JournalEntry | undefined> {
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
