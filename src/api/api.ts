// The macro API on `game.modules.get('pf2e-infiltrator').api` (spec section 13). This file is the one place its calls,
// their arguments and what they return are documented. Every call is for GMs only, acts on the active run unless it is
// given a run journal's id, checks every id against the design and the run before it writes, and then calls the same
// function the interface calls for it: the GM view's button, or for `applyResult` chat Apply's (`EVENT_FOR`). A call
// rejects with an `InfiltratorApiError` whose `code` says why, never with Foundry's own error. Every option of every
// call is checked: a call given an unknown option, or a run id instead of `{ run }`, is refused rather than acting on
// the active run.
import type { z } from 'zod';
import starterDesign from '../../designs/starter-design.json';
import { cardPageName } from '../foundry/card-names';
import {
    addAp as addApCommand,
    addApForReason,
    beginInfiltration as beginCommand,
    endRound as endRoundCommand,
    grantEdgePoint as grantCommand,
    jumpToBand,
    startTimer as startTimerCommand,
    resolveGroup,
} from '../foundry/commands';
import { createDesignJournal, readDesign } from '../foundry/design';
import { format, localize } from '../foundry/i18n';
import { PAGE_TYPES } from '../foundry/page-types';
import {
    type RunReading,
    type RunView,
    appendEvent,
    currentState,
    designIdOfRun,
    membersOf,
    runEntryOf,
    runPageOf,
    setUndone,
} from '../foundry/run-store';
import { schemaErrorMessage } from '../foundry/schema-messages';
import { showCardToPlayers } from '../foundry/show-card';
import { openPreparation, startRun as startRunCommand } from '../foundry/start-run';
import { opensInPreparation } from '../rules/phases';
import { checkDesign as checkRules } from '../rules/checker';
import { migrateDesign } from '../rules/migrations';
import type { RunState } from '../rules/reducer/state';
import type { CardSubject } from '../rules/schema/card';
import type { Degree } from '../rules/schema/common';
import { type Design, designJsonSchema, parseDesign } from '../rules/schema/design';
import type { SchemaError } from '../rules/schema/errors';
import type { EdgePoint } from '../rules/schema/edge-points';
import type { ApPool } from '../rules/schema/effects';
import { type ConversionError, type SubsystemsConversion, convertSubsystemsExport } from '../rules/subsystems-import';
import type { FeasibilityEstimate } from '../rules/feasibility';
import {
    type ImportedEvent,
    importInfiltrations,
    readExport,
    wordedConversionErrors,
} from '../foundry/subsystems-import';
import { foundParty, partyOrNone, readParty } from '../foundry/party';
import { defaultInputs, estimateFor, runInputs } from '../foundry/feasibility-inputs';
import { EVENT_FOR } from '../ui/chat/apply-model';
import { namedWarningMessages } from '../ui/design-messages';
import { openGmView as openGmViewWindow } from '../ui/gm-view/gm-view';
import { libraryEdgePoint } from '../ui/gm-view/models/edge-points';
import {
    type ApiProblem,
    type ApiProblemCode,
    addApSchema,
    bandProblem,
    cardArgumentSchema,
    cardProblem,
    designSource,
    designArgumentSchema,
    eventProblem,
    givenOptions,
    idArgumentSchema,
    grantSchema,
    groupProblem,
    isAlreadyAsAsked,
    isProblem,
    memberProblem,
    OPTIONS,
    parsed,
    reasonProblem,
    resultChoice,
    resultSchema,
    startOptionProblem,
    timerProblem,
    usersProblem,
} from './arguments';

type JournalEntry = foundry.documents.JournalEntry;
type JournalEntryPage = foundry.documents.JournalEntryPage;

/** Which run a call acts on: a run journal's id. Left out, the active run (the world setting). */
export interface RunOption {
    run?: string;
}

/** A design checked by the design checker, or why it did not parse. */
export type DesignCheck =
    | { ok: true; warnings: { code: string; elementId: string; data: Record<string, unknown>; message: string }[] }
    | { ok: false; errors: (SchemaError & { message: string })[] };

/** Where a new design journal goes. */
export interface NewJournalOptions {
    /** The journal's name. Left out, the exported journal's own name. */
    name?: string;
    /** A folder's id. */
    folder?: string;
}

export interface InfiltratorApi {
    /** Opens the GM view of the run, or brings it to the front. */
    openGmView(options?: RunOption): Promise<void>;
    /**
     * Starts a run of a design journal (by id) and makes it the active run. A design with preparation activities opens
     * in the preparation phase, and its start option is given to `beginInfiltration` (Prep done). Otherwise the run
     * begins at once with `startOption`, which is required when the design offers start options.
     */
    startRun(designJournal: string, options?: { startOption?: string }): Promise<{ runId: string; preparing: boolean }>;
    /**
     * Prep done: the infiltration begins with the start option chosen, and preparation is locked. Resolves to the
     * event's id.
     */
    beginInfiltration(options?: RunOption & { startOption?: string }): Promise<string>;
    /** End round: the clock's AP, the round's timers and triggers, and who has acted is cleared. */
    endRound(options?: RunOption): Promise<string>;
    /**
     * Adds AP by hand to one pool (a negative amount takes some away), or applies one of the design's Awareness
     * reasons.
     */
    addAp(change: { pool: ApPool; amount: number } | { reason: string }, options?: RunOption): Promise<string>;
    /** Jumps to a band by its id, as the GM view's Jump does. It does not ask about one jump per encounter. */
    jump(band: string, options?: RunOption): Promise<string>;
    /** Starts an idle timer by its id, as the GM view's Start does. Resolves to the event's id. */
    startTimer(timer: string, options?: RunOption): Promise<string>;
    /**
     * Applies a result on an obstacle, a complication, an opportunity or a preparation activity, as chat Apply does.
     * `pc` is required where the result is one PC's (an individual obstacle, most complications, preparation). Leave
     * `degree` out for an element with no check, which applies its automatic result. A group-scored complication takes
     * `successes` instead, of `rollers` (the party's size when left out). Resolves to the event's id and whether it
     * took effect: the run declines, for example, a second result of a PC who has faced a complication already.
     */
    applyResult(
        result:
            | { target: string; degree?: Degree; option?: string; pc?: string }
            | { target: string; successes: number; rollers?: number },
        options?: RunOption,
    ): Promise<{ eventId: string; tookEffect: boolean }>;
    /** Grants a library entry by id, or a new Edge Point written as in a design file, optionally to a PC. */
    grantEdgePoint(
        grant: { libraryId: string; holder?: string } | { edgePoint: EdgePoint; holder?: string },
        options?: RunOption,
    ): Promise<string>;
    /**
     * Shows a card to every player, or to the listed users (player ids), and brings it to the front for them. Resolves
     * to whom it newly reached (`null` when it reached nobody new); rejects when the show did not go through.
     */
    showCard(
        card: CardSubject,
        options?: RunOption & { users?: string[] },
    ): Promise<{ reached: 'everyone' | string[] | null }>;
    /**
     * Undoes an event by id, or takes the undo back with `{ undone: false }`. The event stays in the log. Resolves to
     * whether anything changed (nothing does when the event is already as asked); rejects when the update did not land.
     */
    undo(eventId: string, options?: RunOption & { undone?: boolean }): Promise<{ changed: boolean }>;
    /** The run's current state, replayed from its log: plain data, GM eyes only. */
    state(options?: RunOption): Promise<RunState>;
    /**
     * Checks a design: a design journal's id, a design object (a design page's `system`) or a whole exported journal.
     * Left out, the active run's design. Resolves to the checker's warnings, or the schema errors when it does not
     * parse.
     */
    checkDesign(design?: string | object, options?: { smallestParty?: number }): Promise<DesignCheck>;
    /**
     * Converts a PF2e Subsystems export (its parsed JSON) into designs, one per infiltration it holds, or says why it
     * is not one, each error worded as `importSubsystemsExport` words it.
     */
    convertSubsystemsExport(
        raw: unknown,
    ): Promise<
        Extract<SubsystemsConversion, { ok: true }> | { ok: false; errors: (ConversionError & { message: string })[] }
    >;
    /**
     * Imports a PF2e Subsystems export (its parsed JSON, or its text) as the import dialog does: converts it, then
     * creates one design journal for each infiltration event (all of them, or those listed by source id), each with
     * an "Import notes" page. Resolves to how each event went, or to the converter's errors, having created nothing.
     */
    importSubsystemsExport(
        raw: unknown,
        options?: { infiltrations?: string[]; folder?: string },
    ): Promise<{ ok: true; imported: ImportedEvent[] } | { ok: false; errors: { code: string; message: string }[] }>;
    /**
     * The feasibility estimate the panel shows, unrounded: for a design journal's id, a design object or an exported
     * journal, or, left out, the active run's design. Party size and level default to the party's (the active run's
     * for its design); the start option and Edge Points to the active run's, or none.
     */
    estimateFeasibility(
        design?: string | object,
        options?: { partySize?: number; level?: number; edgePoints?: number; startOption?: string },
    ): Promise<FeasibilityEstimate>;
    /** The design's JSON Schema, the same as `schemas/design.schema.json`. */
    designSchema(): Promise<Record<string, unknown>>;
    /**
     * Creates a design journal from a design object or a whole exported journal, with Foundry's own import onto a new
     * entry. It is checked against the schema first and refused with the errors when it does not parse.
     */
    createDesignJournal(design: object, options?: NewJournalOptions): Promise<{ journalId: string }>;
    /** Creates a design journal from the starter design that ships with the module. */
    createStarterDesign(options?: NewJournalOptions): Promise<{ journalId: string }>;
}

/** Why a call was refused. `code` is one of `API_PROBLEMS`; the message comes from the language file. */
export class InfiltratorApiError extends Error {
    readonly code: ApiProblemCode;
    readonly data: Record<string, string>;

    constructor({ code, data = {} }: ApiProblem) {
        // The words of a message are text: anything else a script passed is shown as what it is, never as [object Object].
        super(
            format(
                `Api.Error.${code}`,
                Object.fromEntries(Object.entries(data).map(([key, value]) => [key, asText(value)])),
            ),
        );
        this.name = 'InfiltratorApiError';
        this.code = code;
        this.data = data;
    }
}

const asText = (value: unknown): string =>
    typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));

/** An id argument, checked before anything is looked up by it: anything but a non-empty string is badArguments. */
const idOf = (value: unknown): string => checked(parsed(idArgumentSchema, value));

const fail = (code: ApiProblemCode, data?: Record<string, string>): never => {
    throw new InfiltratorApiError({ code, ...(data && { data }) });
};

/** A checked value, or the call rejects with its problem. */
function checked<Value>(value: Value | ApiProblem): Value {
    if (isProblem(value)) throw new InfiltratorApiError(value);
    return value;
}

/** Fails with the first problem found, if any. */
function refuseIf(...problems: (ApiProblem | undefined)[]): void {
    const found = problems.find((problem) => problem !== undefined);
    if (found) throw new InfiltratorApiError(found);
}

/** Every call is for GMs only: a player is refused before anything is read or written. */
function asGm(): void {
    if (!game.user.isGM) fail('gmOnly');
}

interface RunAt {
    entry: JournalEntry;
    page: JournalEntryPage;
    view: RunView;
}

/** A call's options, checked against the keys it takes. */
// Every key of every call's options is optional, so no options at all is the same as `{}`.
const optionsOf = <Schema extends (typeof OPTIONS)[keyof typeof OPTIONS]>(schema: Schema, options: unknown) =>
    (checked(parsed(schema, options)) ?? {}) as NonNullable<z.infer<Schema>>;

/** The run journal a call acts on, readable or not: the one named, else the active run. */
function runEntryAt(run: string | undefined): { entry: JournalEntry; page: JournalEntryPage; reading: RunReading } {
    const entry = runEntryOf(run);
    const page = entry && runPageOf(entry);
    if (!entry || !page) return run === undefined ? fail('noActiveRun') : fail('unknownRun', { id: run });
    return { entry, page, reading: currentState(page) };
}

/** The run a call acts on, read now. */
function runAt(run: string | undefined): RunAt {
    const { entry, page, reading } = runEntryAt(run);
    if (!reading.ok) return fail('runUnreadable', { id: entry.id });
    return { entry, page, view: reading.view };
}

/** The appended event's id, or a rejection when nothing was appended. */
/** A write through Foundry, whose own error (if any) is logged and becomes a write that did not happen. */
const written = <Result>(write: Promise<Result>): Promise<Result | undefined> =>
    write.catch((error: unknown) => {
        console.error(error);
        return undefined;
    });

async function appended(write: Promise<string | undefined>): Promise<string> {
    // The call still rejects, with its own error rather than Foundry's.
    return (await written(write)) ?? fail('notAppended');
}

const partyOf = ({ party }: RunView) => partyOrNone(party);
const playerIds = () => game.users.filter((user) => !user.isGM).map(({ id }) => id);

/** The journal to import and the design in it, with the names Foundry needs when the source gives none. */
const designSourceOf = (source: unknown) =>
    designSource(checked(parsed(designArgumentSchema, source)), {
        journal: localize('Api.NewDesignName'),
        page: localize('Api.DesignPageName'),
        designPageType: PAGE_TYPES.design,
    });

function designCheckOf(raw: unknown, smallestParty: number | undefined): DesignCheck {
    const design = parseDesign(migrateDesign(raw));
    if (!design.ok) return { ok: false, errors: withMessages(design.errors) };
    return { ok: true, warnings: warningsOf(design.design, smallestParty) };
}

const withMessages = (errors: SchemaError[] = []) =>
    errors.map((error) => ({ ...error, message: schemaErrorMessage(error) }));

function warningsOf(design: Design, smallestParty: number | undefined) {
    const warnings = checkRules(design, smallestParty === undefined ? {} : { smallestParty });
    const messages = namedWarningMessages(design, warnings);
    return warnings.map((warning, index) => ({ ...warning, message: messages[index] }));
}

const invalid = (errors: { message: string }[]) =>
    fail('designInvalid', { errors: errors.map(({ message }) => message).join('; ') });

async function newDesignJournal(source: unknown, options: unknown) {
    const { name, folder } = optionsOf(OPTIONS.newJournal, options);
    const { journal, design } = designSourceOf(source);
    const check = designCheckOf(design, undefined);
    if (!check.ok) invalid(check.errors);
    const created = await createDesignJournal({ ...journal, name: name ?? journal.name }, folder).catch(
        (error: unknown) => fail('importFailed', { message: error instanceof Error ? error.message : String(error) }),
    );
    if (created.ok) return { journalId: created.entry.id };
    if (created.problem === 'invalid') return invalid(withMessages(created.errors));
    if (created.problem === 'pageMissing') return fail('designPageMissing');
    if (created.problem === 'pageRefused') return fail('designPageRefused');
    return created.problem === 'notPermitted' ? fail('gmOnly') : fail('notAppended');
}

/** The design's check, from the run's design journal: its warnings, or its schema errors when it breaks the schema. */
function checkOfJournal(designJournal: string, smallestParty: number | undefined): DesignCheck {
    const reading = readDesign(designJournal);
    // A design journal whose design breaks the schema still imported: its errors are what to read back.
    if (!reading.ok && reading.problem === 'invalid') return { ok: false, errors: withMessages(reading.errors) };
    if (!reading.ok) return fail('unknownDesign', { id: designJournal });
    return { ok: true, warnings: warningsOf(reading.design, smallestParty) };
}

const api: InfiltratorApi = {
    async openGmView(options) {
        asGm();
        // An unreadable run still opens: its GM view says what is wrong with it.
        openGmViewWindow(runEntryAt(optionsOf(OPTIONS.run, options).run).entry);
    },

    async startRun(designId, options) {
        asGm();
        const designJournal = idOf(designId);
        const { startOption } = optionsOf(OPTIONS.startRun, options);
        const reading = readDesign(designJournal);
        if (!reading.ok) return fail('unknownDesign', { id: designJournal });
        const preparing = opensInPreparation(reading.design);
        if (preparing && startOption !== undefined) fail('startOptionAtPrepDone');
        if (!preparing) refuseIf(startOptionProblem(reading.design, startOption));
        const run = await written(
            preparing ? openPreparation(reading.entry) : startRunCommand(reading.entry, startOption),
        );
        return { runId: run?.id ?? fail('notAppended'), preparing };
    },

    async beginInfiltration(options) {
        asGm();
        const { run, startOption } = optionsOf(OPTIONS.begin, options);
        const { page, view } = runAt(run);
        if (view.state.phase !== 'preparation') fail('notPreparing');
        refuseIf(startOptionProblem(view.design, startOption));
        return appended(beginCommand(page, startOption));
    },

    async endRound(options) {
        asGm();
        return appended(endRoundCommand(runAt(optionsOf(OPTIONS.run, options).run).page));
    },

    async addAp(change, options) {
        asGm();
        const { page, view } = runAt(optionsOf(OPTIONS.run, options).run);
        const args = checked(parsed(addApSchema, change));
        if ('reason' in args) {
            refuseIf(reasonProblem(view.design, args.reason));
            return appended(addApForReason(page, args.reason));
        }
        return appended(addApCommand(page, args.pool, args.amount));
    },

    async startTimer(timerId, options) {
        asGm();
        const timer = idOf(timerId);
        const { page, view } = runAt(optionsOf(OPTIONS.run, options).run);
        refuseIf(timerProblem(view.design, view.state, timer));
        return appended(startTimerCommand(page, timer));
    },

    async jump(bandId, options) {
        asGm();
        const band = idOf(bandId);
        const { page, view } = runAt(optionsOf(OPTIONS.run, options).run);
        refuseIf(bandProblem(view.design, band));
        return appended(jumpToBand(page, band));
    },

    async applyResult(result, options) {
        asGm();
        const { page, view } = runAt(optionsOf(OPTIONS.run, options).run);
        const args = checked(parsed(resultSchema, result));
        if ('successes' in args) {
            const { rollers } = checked(groupProblem(view.design, membersOf(view), args));
            return tookEffect(page, await appended(resolveGroup(page, args.target, args.successes, rollers)));
        }
        const choice = checked(resultChoice(view.design, view.state, membersOf(view), args));
        return tookEffect(
            page,
            await appended(appendEvent(page, (stamp) => EVENT_FOR[choice.kind](stamp, choice, {}))),
        );
    },

    async grantEdgePoint(grant, options) {
        asGm();
        const { page, view } = runAt(optionsOf(OPTIONS.run, options).run);
        const args = checked(parsed(grantSchema, grant));
        refuseIf(memberProblem(membersOf(view), args.holder));
        if ('edgePoint' in args) return appended(grantCommand(page, args.edgePoint, undefined, args.holder));
        const edgePoint =
            libraryEdgePoint({ design: view.design }, args.libraryId) ??
            fail('unknownLibraryEntry', { id: args.libraryId });
        return appended(grantCommand(page, edgePoint, args.libraryId, args.holder));
    },

    async showCard(card, options) {
        asGm();
        const { run, users = [] } = optionsOf(OPTIONS.show, options);
        const { entry, view } = runAt(run);
        const subject = checked(parsed(cardArgumentSchema, card)) as CardSubject;
        refuseIf(cardProblem(view.design, view.state, partyOf(view), subject), usersProblem(playerIds(), users));
        const name = cardPageName(view.design, view.state, subject) ?? fail('noCard', { kind: subject.kind });
        const outcome = await written(
            showCardToPlayers(entry, view.design, subject, name, users.length ? users : 'everyone'),
        );
        if (!outcome?.shown) return fail('showFailed');
        return { reached: outcome.reached ?? null };
    },

    async undo(eventArgument, options) {
        asGm();
        const eventId = idOf(eventArgument);
        const { run, undone = true } = optionsOf(OPTIONS.undo, options);
        const { page, view } = runAt(run);
        refuseIf(eventProblem(view.state, eventId));
        // Already as asked: nothing to write, and Foundry would answer an empty update with nothing.
        if (isAlreadyAsAsked(view.state, eventId, undone)) return { changed: false };
        if (!(await setUndone(page, eventId, undone))) fail('notAppended');
        return { changed: true };
    },

    async state(options) {
        asGm();
        return structuredClone(runAt(optionsOf(OPTIONS.run, options).run).view.state);
    },

    async checkDesign(design, options) {
        asGm();
        const { smallestParty } = optionsOf(OPTIONS.check, options);
        if (design === undefined) {
            const { entry, reading } = runEntryAt(undefined);
            if (reading.ok) return { ok: true, warnings: warningsOf(reading.view.design, smallestParty) };
            // The run cannot be replayed; its design's own check says why, when the run still names one.
            const designId = designIdOfRun(entry);
            return designId === undefined
                ? fail('runUnreadable', { id: entry.id })
                : checkOfJournal(designId, smallestParty);
        }
        if (typeof design === 'string') return checkOfJournal(design, smallestParty);
        return designCheckOf(designSourceOf(design).design, smallestParty);
    },

    async convertSubsystemsExport(raw) {
        asGm();
        const conversion = convertSubsystemsExport(raw);
        return conversion.ok ? conversion : { ok: false, errors: wordedConversionErrors(conversion.errors) };
    },

    async importSubsystemsExport(raw, options) {
        asGm();
        const { infiltrations, folder } = optionsOf(OPTIONS.import, options);
        const conversion = readExport(raw, localize('Api.Error.notJson'));
        if (!conversion.ok) return conversion;
        const known = conversion.infiltrations.map(({ sourceId }) => sourceId);
        const unknown = infiltrations?.find((id) => !known.includes(id));
        if (unknown !== undefined) fail('unknownInfiltration', { id: unknown });
        const chosen = conversion.infiltrations.filter(({ sourceId }) => infiltrations?.includes(sourceId) ?? true);
        return { ok: true, imported: await importInfiltrations(chosen, folder) };
    },

    async estimateFeasibility(design, options) {
        asGm();
        const chosen = optionsOf(OPTIONS.estimate, options);
        const { design: estimated, inputs } = feasibilitySourceOf(design);
        if (chosen.startOption !== undefined && chosen.startOption !== '')
            refuseIf(startOptionProblem(estimated, chosen.startOption));
        return estimateFor(estimated, { ...inputs, ...givenOptions(chosen) });
    },

    async designSchema() {
        asGm();
        return designJsonSchema();
    },

    async createDesignJournal(design, options) {
        asGm();
        return newDesignJournal(design, options);
    },

    async createStarterDesign(options) {
        asGm();
        return newDesignJournal(starterDesign, options);
    },
};

/** The design an estimate is for, and the inputs it starts from: the active run's, or the world party's. */
function feasibilitySourceOf(design: unknown) {
    if (design === undefined) {
        const { view } = runAt(undefined);
        return { design: view.design, inputs: runInputs(foundParty(view.party), view.state) };
    }
    // The design is checked first: an argument of the wrong shape is refused before anything else is read.
    const estimated = typeof design === 'string' ? designOfJournal(design) : designOfSource(design);
    return { design: estimated, inputs: defaultInputs(foundParty(readParty(game.actors.party))) };
}

/** A design journal's design; one whose design breaks the schema is refused with its errors, as checkDesign says. */
function designOfJournal(id: string): Design {
    const reading = readDesign(id);
    if (reading.ok) return reading.design;
    if (reading.problem === 'invalid') return invalid(withMessages(reading.errors));
    return fail('unknownDesign', { id });
}

/** A design object or an exported journal's design, parsed. */
function designOfSource(source: unknown): Design {
    const parsed = parseDesign(migrateDesign(designSourceOf(source).design));
    return parsed.ok ? parsed.design : invalid(withMessages(parsed.errors));
}

/** The appended event's id, and whether it took effect: the run may decline it, which its log entry says. */
function tookEffect(page: JournalEntryPage, eventId: string): { eventId: string; tookEffect: boolean } {
    const reading = currentState(page);
    const entry = reading.ok ? reading.view.state.log.find(({ event }) => event.id === eventId) : undefined;
    return { eventId, tookEffect: entry !== undefined && !entry.declined && !entry.missing };
}

/** The API object the module sets on itself during `init`. */
export const infiltratorApi = (): InfiltratorApi => api;
