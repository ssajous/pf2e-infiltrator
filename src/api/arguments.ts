// What the macro API checks before it writes anything, worked out without Foundry so that it can be tested. Each check
// answers a problem (a code from the language file's `Api.Error` and its data) or nothing. The API never appends an
// event that names something the design or the run lacks.
import { z } from 'zod';
import type { Party, PartyMember } from '../rules/party';
import { playerCard } from '../rules/player-cards';
import type { RunState } from '../rules/reducer/state';
import { CARD_KINDS, type CardSubject, isElementKind } from '../rules/schema/card';
import { degreeSchema } from '../rules/schema/common';
import type { Design } from '../rules/schema/design';
import { edgePointSchema } from '../rules/schema/edge-points';
import { apPoolSchema } from '../rules/schema/effects';
import { type ApplyChoice, applyChoice } from '../ui/chat/apply-model';

export interface ApiProblem {
    code: ApiProblemCode;
    data?: Record<string, string>;
}

/** Every problem the API reports. Each has a line under `Api.Error` in the language file. */
export const API_PROBLEMS = [
    'gmOnly',
    'noRun',
    'runUnreadable',
    'notAppended',
    'badArguments',
    'unknownDesign',
    'designInvalid',
    'startOptionNeeded',
    'unknownStartOption',
    'startOptionAtPrepDone',
    'notPreparing',
    'unknownReason',
    'unknownBand',
    'unknownElement',
    'unknownLibraryEntry',
    'notInParty',
    'needsPc',
    'groupScored',
    'faced',
    'unknownEvent',
    'noCard',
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

/** The run to act on: a run journal's id, else the active run. */
export const runOptionSchema = z.strictObject({ run: z.string().min(1).optional() }).optional();

/** `addAp`: a manual change to one pool, or one of the design's Awareness reasons. */
export const addApSchema = z.union([
    z.strictObject({ pool: apPoolSchema, amount: z.int() }),
    z.strictObject({ reason: z.string().min(1) }),
]);

export const resultSchema = z.strictObject({
    target: z.string().min(1),
    degree: degreeSchema,
    option: z.string().min(1).optional(),
    pc: z.string().min(1).optional(),
});

/** `grantEdgePoint`: a library entry by id, or a new Edge Point as an author writes one. */
export const grantSchema = z.union([
    z.strictObject({ libraryId: z.string().min(1), holder: z.string().min(1).optional() }),
    z.strictObject({ edgePoint: edgePointSchema, holder: z.string().min(1).optional() }),
]);

export const cardSubjectSchema = z.strictObject({ kind: z.enum(CARD_KINDS), id: z.string().min(1).optional() });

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

export const libraryProblem = (design: Design, id: string): ApiProblem | undefined =>
    design.edgeLibrary.some((entry) => entry.id === id) ? undefined : problem('unknownLibraryEntry', { id });

/** A PC named by a call must be one of the party's members. */
export const memberProblem = (members: PartyMember[], pc: string | undefined): ApiProblem | undefined =>
    pc === undefined || members.some(({ id }) => id === pc) ? undefined : problem('notInParty', { id: pc });

export const eventProblem = (state: RunState, eventId: string): ApiProblem | undefined =>
    state.log.some(({ event }) => event.id === eventId) ? undefined : problem('unknownEvent', { id: eventId });

/** A card the run can show: an element card names an element the design has and that has a card. */
export function cardProblem(
    design: Design,
    state: RunState,
    party: Party,
    subject: CardSubject,
): ApiProblem | undefined {
    if (isElementKind(subject.kind) && subject.id === undefined) return problem('noCard', { kind: subject.kind });
    return playerCard(design, state, party, subject, { pcs: [] }) === undefined
        ? problem('noCard', { kind: subject.kind, id: subject.id ?? '' })
        : undefined;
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
    result: z.infer<typeof resultSchema>,
): ApplyChoice | ApiProblem {
    const notMember = memberProblem(members, result.pc);
    if (notMember) return notMember;
    const choice = applyChoice({
        design,
        state,
        members,
        target: { element: result.target, ...(result.option !== undefined && { option: result.option }) },
        degree: result.degree,
        ...(result.pc !== undefined && { actor: result.pc }),
    });
    if (!choice) return problem('unknownElement', { id: result.target, option: result.option ?? '' });
    return choice.useGmView ? problem(WHY_NOT[choice.useGmView], { id: result.target }) : choice;
}
