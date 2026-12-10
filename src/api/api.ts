// The macro API on `game.modules.get('pf2e-infiltrator').api` (spec section 13). This file is the one place its calls,
// their arguments and what they return are documented. Every call is for GMs only, acts on the active run unless it is
// given a run journal's id, checks every id against the design and the run before it writes, and then calls the same
// function the GM view's button calls. A call rejects with an `InfiltratorApiError` whose `code` says why.
import starterDesign from '../../designs/starter-design.json';
import { cardPageName } from '../foundry/card-names';
import {
    addAp as addApCommand,
    addApForReason,
    beginInfiltration as beginCommand,
    endRound as endRoundCommand,
    grantEdgePoint as grantCommand,
    jumpToBand,
} from '../foundry/commands';
import { createDesignJournal, readDesign } from '../foundry/design';
import { format, localize } from '../foundry/i18n';
import { PAGE_TYPES } from '../foundry/page-types';
import { type RunView, appendEvent, currentState, runEntryOf, runPageOf, setUndone } from '../foundry/run-store';
import { schemaErrorMessage } from '../foundry/schema-messages';
import { showCardToPlayers } from '../foundry/show-card';
import { openPreparation, opensInPreparation, startRun as startRunCommand } from '../foundry/start-run';
import { checkDesign as checkRules } from '../rules/checker';
import { migrateDesign } from '../rules/migrations';
import { NO_PARTY } from '../rules/party';
import type { RunState } from '../rules/reducer/state';
import type { CardSubject } from '../rules/schema/card';
import type { Degree } from '../rules/schema/common';
import { type Design, designJsonSchema, parseDesign } from '../rules/schema/design';
import type { SchemaError } from '../rules/schema/errors';
import type { EdgePoint } from '../rules/schema/edge-points';
import type { ApPool } from '../rules/schema/effects';
import { type SubsystemsConversion, convertSubsystemsExport } from '../rules/subsystems-import';
import { EVENT_FOR } from '../ui/chat/apply-model';
import { warningMessage } from '../ui/design-messages';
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
    eventProblem,
    grantSchema,
    isProblem,
    libraryProblem,
    memberProblem,
    parsed,
    reasonProblem,
    resultChoice,
    resultSchema,
    runOptionSchema,
    showOptionsSchema,
    startOptionProblem,
    undoOptionsSchema,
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
    /** Prep done: the infiltration begins with the start option chosen, and preparation is locked. Resolves to the event's id. */
    beginInfiltration(options?: RunOption & { startOption?: string }): Promise<string>;
    /** End round: the clock's AP, the round's timers and triggers, and who has acted is cleared. */
    endRound(options?: RunOption): Promise<string>;
    /** Adds AP by hand to one pool (a negative amount takes some away), or applies one of the design's Awareness reasons. */
    addAp(change: { pool: ApPool; amount: number } | { reason: string }, options?: RunOption): Promise<string>;
    /** Jumps to a band by its id, as the GM view's Jump does. It does not ask about one jump per encounter. */
    jump(band: string, options?: RunOption): Promise<string>;
    /**
     * Applies a result on an obstacle, a complication, an opportunity or a preparation activity, as chat Apply does.
     * `pc` is required where the result is one PC's (an individual obstacle, most complications, preparation). A
     * group-scored complication is resolved from the GM view.
     */
    applyResult(
        result: { target: string; degree: Degree; option?: string; pc?: string },
        options?: RunOption,
    ): Promise<string>;
    /** Grants a library entry by id, or a new Edge Point written as in a design file, optionally to a PC. */
    grantEdgePoint(
        grant: { libraryId: string; holder?: string } | { edgePoint: EdgePoint; holder?: string },
        options?: RunOption,
    ): Promise<string>;
    /**
     * Shows a card to every player, or to the listed users (player ids), and brings it to the front for them. Resolves
     * to whom it newly reached, if anyone.
     */
    showCard(
        card: CardSubject,
        options?: RunOption & { users?: string[] },
    ): Promise<{ reached: 'everyone' | string[] | null }>;
    /** Undoes an event by id, or takes the undo back with `{ undone: false }`. The event stays in the log. */
    undo(eventId: string, options?: RunOption & { undone?: boolean }): Promise<void>;
    /** The run's current state, replayed from its log: plain data, GM eyes only. */
    state(options?: RunOption): Promise<RunState>;
    /**
     * Checks a design: a design journal's id, a design object (a design page's `system`) or a whole exported journal.
     * Left out, the active run's design. Resolves to the checker's warnings, or the schema errors when it does not parse.
     */
    checkDesign(design?: string | object, options?: { smallestParty?: number }): Promise<DesignCheck>;
    /** Converts a PF2e Subsystems export (its parsed JSON) into designs, one per infiltration it holds. */
    convertSubsystemsExport(raw: unknown): Promise<SubsystemsConversion>;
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
        super(format(`Api.Error.${code}`, data));
        this.name = 'InfiltratorApiError';
        this.code = code;
        this.data = data;
    }
}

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

/** The run a call acts on, read now. */
function runAt(options: unknown): RunAt {
    const { run } = checked(parsed(runOptionSchema, options === undefined ? undefined : pickRun(options))) ?? {};
    const entry = runEntryOf(run);
    const page = entry && runPageOf(entry);
    if (!entry || !page) return fail('noRun', { id: run ?? '' });
    const reading = currentState(page);
    if (!reading.ok) return fail('runUnreadable', { id: entry.id });
    return { entry, page, view: reading.view };
}

/** Only `run` of a call's options names the run; the call checks the rest itself. */
const pickRun = (options: unknown) =>
    typeof options === 'object' && options !== null && 'run' in options ? { run: options.run } : {};

/** The appended event's id, or a rejection when nothing was appended. */
async function appended(write: Promise<string | undefined>): Promise<string> {
    const id = await write;
    return id ?? fail('notAppended');
}

const membersOf = ({ party }: RunView) => (party.found ? party.party.members : []);
const partyOf = ({ party }: RunView) => (party.found ? party.party : NO_PARTY);
const playerIds = () => game.users.filter((user) => !user.isGM).map(({ id }) => id);

/** The journal to import and the design in it, with the names Foundry needs when the source gives none. */
const designSourceOf = (source: object) =>
    designSource(source, {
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

const warningsOf = (design: Design, smallestParty: number | undefined) =>
    checkRules(design, smallestParty === undefined ? {} : { smallestParty }).map((warning) => ({
        ...warning,
        message: warningMessage(warning),
    }));

async function newDesignJournal(source: object, { name, folder }: NewJournalOptions = {}) {
    const { journal, design } = designSourceOf(source);
    const check = designCheckOf(design, undefined);
    if (!check.ok) fail('designInvalid', { errors: check.errors.map(({ message }) => message).join('; ') });
    const entry = await createDesignJournal({ ...journal, name: name ?? journal.name }, folder);
    return { journalId: entry?.id ?? fail('notAppended') };
}

const api: InfiltratorApi = {
    async openGmView(options) {
        asGm();
        openGmViewWindow(runAt(options).entry);
    },

    async startRun(designJournal, options = {}) {
        asGm();
        const reading = readDesign(designJournal);
        if (!reading.ok) return fail('unknownDesign', { id: designJournal });
        const preparing = opensInPreparation(reading.design);
        if (preparing && options.startOption !== undefined) fail('startOptionAtPrepDone');
        if (!preparing) refuseIf(startOptionProblem(reading.design, options.startOption));
        const run = preparing
            ? await openPreparation(reading.entry)
            : await startRunCommand(reading.entry, options.startOption);
        return { runId: run?.id ?? fail('notAppended'), preparing };
    },

    async beginInfiltration(options = {}) {
        asGm();
        const { page, view } = runAt(options);
        if (view.state.phase !== 'preparation') fail('notPreparing');
        refuseIf(startOptionProblem(view.design, options.startOption));
        return appended(beginCommand(page, options.startOption));
    },

    async endRound(options) {
        asGm();
        return appended(endRoundCommand(runAt(options).page));
    },

    async addAp(change, options) {
        asGm();
        const { page, view } = runAt(options);
        const args = checked(parsed(addApSchema, change));
        if ('reason' in args) {
            refuseIf(reasonProblem(view.design, args.reason));
            return appended(addApForReason(page, args.reason));
        }
        return appended(addApCommand(page, args.pool, args.amount));
    },

    async jump(band, options) {
        asGm();
        const { page, view } = runAt(options);
        refuseIf(bandProblem(view.design, band));
        return appended(jumpToBand(page, band));
    },

    async applyResult(result, options) {
        asGm();
        const { page, view } = runAt(options);
        const args = checked(parsed(resultSchema, result));
        const choice = checked(resultChoice(view.design, view.state, membersOf(view), args));
        return appended(appendEvent(page, (stamp) => EVENT_FOR[choice.kind](stamp, choice, {})));
    },

    async grantEdgePoint(grant, options) {
        asGm();
        const { page, view } = runAt(options);
        const args = checked(parsed(grantSchema, grant));
        refuseIf(memberProblem(membersOf(view), args.holder));
        if ('edgePoint' in args) return appended(grantCommand(page, args.edgePoint, undefined, args.holder));
        refuseIf(libraryProblem(view.design, args.libraryId));
        const edgePoint = libraryEdgePoint({ design: view.design }, args.libraryId) ?? fail('unknownLibraryEntry');
        return appended(grantCommand(page, edgePoint, args.libraryId, args.holder));
    },

    async showCard(card, options = {}) {
        asGm();
        const { entry, view } = runAt(options);
        const subject = checked(parsed(cardArgumentSchema, card)) as CardSubject;
        const users = checked(parsed(showOptionsSchema, options))?.users ?? [];
        refuseIf(cardProblem(view.design, view.state, partyOf(view), subject), usersProblem(playerIds(), users));
        const name = cardPageName(view.design, view.state, subject) ?? fail('noCard', { kind: subject.kind });
        const reached = await showCardToPlayers(entry, view.design, subject, name, users.length ? users : 'everyone');
        return { reached: reached ?? null };
    },

    async undo(eventId, options = {}) {
        asGm();
        const { page, view } = runAt(options);
        const { undone = true } = checked(parsed(undoOptionsSchema, options)) ?? {};
        refuseIf(eventProblem(view.state, eventId));
        await setUndone(page, eventId, undone);
    },

    async state(options) {
        asGm();
        return structuredClone(runAt(options).view.state);
    },

    async checkDesign(design, options = {}) {
        asGm();
        if (design === undefined)
            return { ok: true, warnings: warningsOf(runAt(undefined).view.design, options.smallestParty) };
        if (typeof design === 'string') {
            const reading = readDesign(design);
            // A design journal whose design breaks the schema still imported: its errors are what to read back.
            if (!reading.ok && reading.problem === 'invalid')
                return { ok: false, errors: withMessages(reading.errors) };
            if (!reading.ok) return fail('unknownDesign', { id: design });
            return { ok: true, warnings: warningsOf(reading.design, options.smallestParty) };
        }
        return designCheckOf(designSourceOf(design).design, options.smallestParty);
    },

    async convertSubsystemsExport(raw) {
        asGm();
        return convertSubsystemsExport(raw);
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

/** The API object the module sets on itself during `init`. */
export const infiltratorApi = (): InfiltratorApi => api;
