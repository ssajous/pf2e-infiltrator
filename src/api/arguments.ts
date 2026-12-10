// What the macro API checks before it writes anything, worked out without Foundry so that it can be tested. Each check
// answers a problem (a code from the language file's `Api.Error` and its data) or nothing. The API never appends an
// event that names something the design or the run lacks.
import { z } from 'zod';
import { INPUT_BOUNDS } from '../foundry/feasibility-inputs';
import type { DesignJournalExport } from '../foundry/journal-export';
import type { Party, PartyMember } from '../rules/party';
import { playerCard } from '../rules/player-cards';
import type { RunState } from '../rules/reducer/state';
import { CARD_KINDS, type CardSubject, isElementKind } from '../rules/schema/card';
import { degreeSchema } from '../rules/schema/common';
import type { Design } from '../rules/schema/design';
import { edgePointSchema } from '../rules/schema/edge-points';
import { apPoolSchema } from '../rules/schema/effects';
import { type ApplyChoice, NEEDS_DEGREE, applyChoice, findElement } from '../ui/chat/apply-model';

export interface ApiProblem {
    code: ApiProblemCode;
    data?: Record<string, string>;
}

/** Every problem the API reports. Each has a line under `Api.Error` in the language file. */
export const API_PROBLEMS = [
    'gmOnly',
    'runUnreadable',
    'notAppended',
    'badArguments',
    'unknownRun',
    'noActiveRun',
    'unknownDesign',
    'designInvalid',
    'designPageMissing',
    'designPageRefused',
    'startOptionNeeded',
    'unknownStartOption',
    'startOptionAtPrepDone',
    'notPreparing',
    'unknownReason',
    'unknownBand',
    'unknownTimer',
    'timerNotIdle',
    'unknownElement',
    'unknownOption',
    'degreeNeeded',
    'noCheck',
    'notGroupScored',
    'tooManySuccesses',
    'noRollers',
    'unknownLibraryEntry',
    'importFailed',
    'unknownInfiltration',
    'notInParty',
    'needsPc',
    'groupScored',
    'faced',
    'unknownEvent',
    'noCard',
    'noCardFor',
    'showFailed',
    'unknownUser',
] as const;
export type ApiProblemCode = (typeof API_PROBLEMS)[number];

const problem = (code: ApiProblemCode, data?: Record<string, string>): ApiProblem => ({
    code,
    ...(data && { data }),
});

/** Arguments that do not have the shape a call takes, with the first place they go wrong. */
export function parsed<Schema extends z.ZodType>(schema: Schema, value: unknown): z.infer<Schema> | ApiProblem {
    const result = schema.safeParse(value);
    if (result.success) return result.data;
    const [issue] = result.error.issues;
    return problem('badArguments', { path: issue.path.map(String).join('.') || '/', message: issue.message });
}

export const isProblem = (value: unknown): value is ApiProblem =>
    typeof value === 'object' && value !== null && 'code' in value && API_PROBLEMS.includes((value as ApiProblem).code);

/** An id a call takes as its first argument (a design journal's, a timer's, a band's, an event's). */
export const idArgumentSchema = z.string().min(1);

/** The run to act on: a run journal's id, else the active run. */
const runKey = { run: z.string().min(1).optional() };

/**
 * The options a call was given that hold a value. A key passed as undefined survives parsing, and spread over a
 * default it would erase it (`{ partySize: undefined }` would estimate a party of none).
 */
export const givenOptions = <Options extends object>(options: Options): Partial<Options> =>
    Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) as Partial<Options>;

/**
 * The options each call takes, each one strict: anything but an object of these keys (a run id passed as a string,
 * a misspelt key) is refused, so a call never acts on the wrong run.
 */
export const OPTIONS = {
    run: z.strictObject(runKey).optional(),
    startRun: z.strictObject({ startOption: z.string().min(1).optional() }).optional(),
    begin: z.strictObject({ ...runKey, startOption: z.string().min(1).optional() }).optional(),
    // Left out, every player; a list must name someone, since an empty one would also mean everyone.
    show: z.strictObject({ ...runKey, users: z.array(z.string().min(1)).min(1).optional() }).optional(),
    undo: z.strictObject({ ...runKey, undone: z.boolean().optional() }).optional(),
    check: z.strictObject({ smallestParty: z.int().positive().optional() }).optional(),
    /** Left out, each comes from the party (or the active run): the panel's own defaults. */
    estimate: z
        .strictObject({
            partySize: z.int().min(INPUT_BOUNDS.partySize.min).max(INPUT_BOUNDS.partySize.max).optional(),
            level: z.int().min(INPUT_BOUNDS.level.min).max(INPUT_BOUNDS.level.max).optional(),
            edgePoints: z.int().min(INPUT_BOUNDS.edgePoints.min).max(INPUT_BOUNDS.edgePoints.max).optional(),
            startOption: z.string().optional(),
        })
        .optional(),
    import: z
        .strictObject({
            infiltrations: z.array(z.string().min(1)).optional(),
            folder: z.string().min(1).optional(),
        })
        .optional(),
    newJournal: z.strictObject({ name: z.string().min(1).optional(), folder: z.string().min(1).optional() }).optional(),
};

/** `addAp`: a manual change to one pool, or one of the design's Awareness reasons. */
export const addApSchema = z.union([
    z.strictObject({
        pool: apPoolSchema,
        amount: z.int().refine((amount) => amount !== 0, 'an amount of 0 adds nothing'),
    }),
    z.strictObject({ reason: z.string().min(1) }),
]);

/**
 * `applyResult`: a degree for whoever rolled (no degree for an element with no check, which applies its automatic
 * result), or, for a group-scored complication, how many of the rollers succeeded.
 */
export const resultSchema = z.union([
    z.strictObject({
        target: z.string().min(1),
        degree: degreeSchema.optional(),
        option: z.string().min(1).optional(),
        pc: z.string().min(1).optional(),
    }),
    z.strictObject({ target: z.string().min(1), successes: z.int().min(0), rollers: z.int().min(1).optional() }),
]);
type ResultArgument = z.infer<typeof resultSchema>;
type GroupResult = Extract<ResultArgument, { successes: number }>;
type DegreeResult = Exclude<ResultArgument, GroupResult>;

/** `grantEdgePoint`: a library entry by id, or a new Edge Point as an author writes one. */
export const grantSchema = z.union([
    z.strictObject({ libraryId: z.string().min(1), holder: z.string().min(1).optional() }),
    z.strictObject({ edgePoint: edgePointSchema, holder: z.string().min(1).optional() }),
]);

const cardSubjectSchema = z.strictObject({ kind: z.enum(CARD_KINDS), id: z.string().min(1).optional() });

/** A start option the design offers. Required when it offers any, as the Start run dialog asks for one. */
export function startOptionProblem(design: Design, startOption: string | undefined): ApiProblem | undefined {
    const ids = design.startOptions.map(({ id }) => id);
    if (startOption === undefined)
        return ids.length > 0 ? problem('startOptionNeeded', { options: ids.join(', ') }) : undefined;
    return ids.includes(startOption) ? undefined : problem('unknownStartOption', { id: startOption });
}

export const reasonProblem = (design: Design, reason: string): ApiProblem | undefined =>
    design.awareness.reasons.some(({ id }) => id === reason) ? undefined : problem('unknownReason', { id: reason });

export const bandProblem = (design: Design, band: string): ApiProblem | undefined =>
    design.awareness.bands.some(({ id }) => id === band) ? undefined : problem('unknownBand', { id: band });

/** A timer started by hand must be one of the design's, and idle: one running or fired has its start already. */
export function timerProblem(design: Design, state: RunState, timer: string): ApiProblem | undefined {
    if (!design.timers.some(({ id }) => id === timer)) return problem('unknownTimer', { id: timer });
    return state.timers[timer]?.status === 'idle' ? undefined : problem('timerNotIdle', { id: timer });
}

/** A PC named by a call must be one of the party's members. */
export const memberProblem = (members: PartyMember[], pc: string | undefined): ApiProblem | undefined =>
    pc === undefined || members.some(({ id }) => id === pc) ? undefined : problem('notInParty', { id: pc });

/** Whether the event is already undone, or already not, as an undo call asks: then there is nothing to write. */
export const isAlreadyAsAsked = (state: RunState, eventId: string, undone: boolean): boolean =>
    (state.log.find(({ event }) => event.id === eventId)?.event.undone ?? false) === undone;

export const eventProblem = (state: RunState, eventId: string): ApiProblem | undefined =>
    state.log.some(({ event }) => event.id === eventId) ? undefined : problem('unknownEvent', { id: eventId });

/** A card the run can show: an element card names an element the design has and that has a card. */
export function cardProblem(
    design: Design,
    state: RunState,
    party: Party,
    subject: CardSubject,
): ApiProblem | undefined {
    if (playerCard(design, state, party, subject, { pcs: [] }) !== undefined) return undefined;
    return subject.id === undefined
        ? problem('noCard', { kind: subject.kind })
        : problem('noCardFor', { kind: subject.kind, id: subject.id });
}

/** Users named for showing a card must be players (not GMs) the world has. */
export function usersProblem(players: string[], users: string[]): ApiProblem | undefined {
    const unknown = users.find((user) => !players.includes(user));
    return unknown === undefined ? undefined : problem('unknownUser', { id: unknown });
}

const WHY_NOT: Record<NonNullable<ApplyChoice['useGmView']>, ApiProblemCode> = {
    needsPc: 'needsPc',
    groupScored: 'groupScored',
    faced: 'faced',
};

/**
 * The result to apply, worked out as chat Apply works it out (`applyChoice`): which event, for which PC. A problem
 * when the design lacks the element or the option, the PC is not in the party, or the result cannot be applied for
 * that PC.
 */
export function resultChoice(
    design: Design,
    state: RunState,
    members: PartyMember[],
    result: DegreeResult,
): ApplyChoice | ApiProblem {
    const notMember = memberProblem(members, result.pc);
    if (notMember) return notMember;
    const found = findElement({ design, state, target: { element: result.target } });
    if (!found) return problem('unknownElement', { id: result.target });
    const { options } = found;
    if (result.option !== undefined && !options.some(({ id }) => id === result.option))
        return problem('unknownOption', { id: result.target, option: result.option });
    // Only an element with no check has an automatic result, applied with no degree; a degree on one would use a
    // result by degree it does not have, and so do nothing while the resolution is recorded.
    if (result.degree === undefined && options.length > 0) return problem('degreeNeeded', { id: result.target });
    if (result.degree !== undefined && options.length === 0 && !NEEDS_DEGREE.has(found.kind))
        return problem('noCheck', { id: result.target });
    const choice = applyChoice({
        design,
        state,
        members,
        target: { element: result.target, ...(result.option !== undefined && { option: result.option }) },
        ...(result.degree !== undefined && { degree: result.degree }),
        ...(result.pc !== undefined && { actor: result.pc }),
    });
    if (!choice) return problem('unknownElement', { id: result.target });
    if (choice.degree === undefined && NEEDS_DEGREE.has(choice.kind))
        return problem('degreeNeeded', { id: result.target });
    return choice.useGmView ? problem(WHY_NOT[choice.useGmView], { id: result.target }) : choice;
}

/**
 * A group-scored complication judged by its count of successes, as the GM view's Resolve does: the rollers default
 * to the party, there must be some, and no more successes than rollers.
 */
export function groupProblem(
    design: Design,
    members: PartyMember[],
    result: GroupResult,
): { rollers: number } | ApiProblem {
    const complication = design.complications.find(({ id }) => id === result.target);
    if (!complication) return problem('unknownElement', { id: result.target });
    if (complication.rollers.kind !== 'groupScored') return problem('notGroupScored', { id: result.target });
    const rollers = result.rollers ?? members.length;
    if (rollers < 1) return problem('noRollers', { id: result.target });
    if (result.successes > rollers)
        return problem('tooManySuccesses', { successes: String(result.successes), rollers: String(rollers) });
    return { rollers };
}

/** The names a design journal gets when its source gives none. Foundry refuses a blank page name. */
interface DefaultNames {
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

/** A design or an exported journal: an object, and nothing else, so that a script's mistake is told and not thrown. */
export const designArgumentSchema = z.custom<object>(
    (value) => typeof value === 'object' && value !== null && !Array.isArray(value),
    'a design object or an exported journal',
);

/** A card subject as the API takes one: an element card names its element, a card of the run names none. */
export const cardArgumentSchema = cardSubjectSchema.refine(
    ({ kind, id }) => isElementKind(kind) === (id !== undefined),
    {
        message:
            'an obstacle, complication, opportunity or objective card names its id; Preparation and How It Works name none',
    },
);
