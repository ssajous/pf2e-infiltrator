// What the Apply button on a check message does (spec section 11), worked out without Foundry so that it can be
// tested. The Foundry layer reads the message and appends the event.
import { CORE_RESULTS, isSuccess } from '../../rules/core-results';
import { type Worded, worded } from '../gm-view/models/details';
import { nameLookup } from '../gm-view/models/names';
import type { PartyMember } from '../../rules/party';
import type { ComplicationState, RunState } from '../../rules/reducer/state';
import { type RollOptionTarget, findRollOption } from '../../rules/roll-links';
import type { CheckOption } from '../../rules/schema/checks';
import { type Degree, degreeSchema } from '../../rules/schema/common';
import type { Complication } from '../../rules/schema/complications';
import type { Design } from '../../rules/schema/design';
import type { EventStamp, LogEvent } from '../../rules/schema/events';
import {
    complicationResolvedEvent,
    opportunityResultEvent,
    preparationResultEvent,
    resultEvent,
} from '../../rules/events';
import {
    hasFaced,
    isGroupScored,
    resultNeedsPc,
    resultPc,
    takesResultsLikeObstacle,
} from '../../rules/complication-rollers';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** A check message that Apply can act on: what its module roll option names, and pf2e's recorded outcome. */
export interface Check {
    target: RollOptionTarget;
    degree: Degree;
}

/**
 * The module roll option and pf2e's recorded outcome of a check message, read from its flags under `pf2e.context`
 * (`src/module/system/check/check.ts` in pf2e 8.7.0). Undefined for any other message, or a check with no outcome.
 */
export function checkOf(flags: Record<string, unknown>): Check | undefined {
    const context = isRecord(flags.pf2e) ? flags.pf2e.context : undefined;
    if (!isRecord(context) || !Array.isArray(context.options)) return undefined;
    const target = findRollOption(context.options);
    const degree = degreeSchema.safeParse(context.outcome);
    return target && degree.success ? { target, degree: degree.data } : undefined;
}

export interface ApplyInput {
    design: Design;
    state: RunState;
    members: PartyMember[];
    /** The element and the option rolled, as a check message's module roll option names them. */
    target: Pick<RollOptionTarget, 'element'> & { option?: string };
    /**
     * pf2e's recorded outcome (`flags.pf2e.context.outcome`). The macro API may leave it out for an element with no
     * check, which then applies its automatic result.
     */
    degree?: Degree;
    /** The actor that rolled, from the message's speaker. */
    actor?: string;
    /** The chat message, when the result comes from one. */
    message?: string;
}

/**
 * Which event Apply appends: a result on an obstacle (or on a complication with IP, worked on like one), the
 * resolution of a complication, an opportunity's result, or a preparation activity's result.
 */
type ApplyKind = 'result' | 'complication' | 'opportunity' | 'preparation';

export interface ApplyChoice {
    kind: ApplyKind;
    element: string;
    name: string;
    /** The option rolled, when it is known. */
    option?: string;
    /** The option's approach line, or its id when it has none. Empty when no option is known. */
    optionName: string;
    /** Absent for the automatic result of an element with no check. */
    degree?: Degree;
    /** The PC who rolled, when the actor is a party member. */
    pc?: string;
    /** What the core result adds, for a result: IP on a success, AP on a failure. */
    core?: { ip: number; ap: number };
    /** What the named option adds on a success (its `onSuccess` effects), worded as the log words them. */
    optionEffects: Worded[];
    /**
     * What became of the live event that already came from this message, if one did: it took effect, the run gave it
     * nothing to do, or it names something the design no longer has. Undoing it makes the message appliable again.
     */
    applied?: AppliedOutcome;
    /** Why this message cannot be applied from chat, so the GM applies it from the GM view instead. */
    useGmView?: UseGmView;
}

/**
 * The result needs a PC and whoever rolled is not one of the party; every PC rolls on the complication and the party
 * is scored as one; or the PC who rolled has already faced the every-PC complication.
 */
export type UseGmView = 'needsPc' | 'groupScored' | 'faced';

export interface Found {
    kind: ApplyKind;
    name: string;
    options: CheckOption[];
    /** The PC the result is for, given who rolled, and why it cannot be applied from chat. */
    pcFor: (roller: string | undefined) => { pc?: string; useGmView?: UseGmView };
}

const anyone = (roller: string | undefined) => (roller === undefined ? {} : { pc: roller });

/** A complication's result follows who rolls on it, as in the GM view's attention list. */
function complicationPcFor(complication: Complication, state: ComplicationState): Found['pcFor'] {
    const rollers = complication.rollers.kind;
    return (roller) => {
        if (isGroupScored(rollers)) return { useGmView: 'groupScored' };
        const pc = resultPc(rollers, state, roller);
        if (pc === undefined) return resultNeedsPc(complication) ? { useGmView: 'needsPc' } : {};
        return hasFaced(rollers, state, pc) ? { pc, useGmView: 'faced' } : { pc };
    };
}

/** The element a result names, what kind of result it takes, and its check options. */
export function findElement({
    design,
    state,
    target,
}: Pick<ApplyInput, 'design' | 'state' | 'target'>): Found | undefined {
    const obstacle = design.obstacles.find(({ id }) => id === target.element);
    if (obstacle) {
        const individual = obstacle.scope === 'individual';
        const pcFor = (roller: string | undefined) =>
            roller === undefined && individual ? { useGmView: 'needsPc' as const } : anyone(roller);
        return { kind: 'result', name: obstacle.name, options: obstacle.options, pcFor };
    }
    const complication = design.complications.find(({ id }) => id === target.element);
    if (complication) {
        // A complication worked on like an obstacle takes a result, by anyone.
        if (takesResultsLikeObstacle(complication))
            return { kind: 'result', name: complication.name, options: complication.options, pcFor: anyone };
        const pcFor = complicationPcFor(complication, state.complications[complication.id]);
        return { kind: 'complication', name: complication.name, options: complication.options, pcFor };
    }
    const opportunity = design.opportunities.find(({ id }) => id === target.element);
    if (opportunity)
        return { kind: 'opportunity', name: opportunity.name, options: opportunity.options, pcFor: anyone };
    const activity = design.preparation.activities.find(({ id }) => id === target.element);
    // A preparation result is always one PC's: it counts against their limit and they hold what it grants.
    const pcFor = (roller: string | undefined) =>
        roller === undefined ? { useGmView: 'needsPc' as const } : { pc: roller };
    if (activity) return { kind: 'preparation', name: activity.name, options: activity.options, pcFor };
    return undefined;
}

type AppliedOutcome = 'tookEffect' | 'declined' | 'orphaned';

/** Where an applied result came from: a chat message, or nothing (the macro API). */
interface AppliedFrom {
    message?: string;
}

/** Kinds of result that always carry a degree: a result on an obstacle (by the core rule) and a preparation result. */
export const NEEDS_DEGREE: ReadonlySet<ApplyKind> = new Set(['result', 'preparation']);

function degreeOf({ degree, kind }: ApplyChoice): Degree {
    if (degree === undefined) throw new Error(`a ${kind} result needs a degree`);
    return degree;
}

/** The event each kind of result appends: the same as the GM view's buttons, with the option, the PC and the message. */
export const EVENT_FOR: Record<ApplyKind, (stamp: EventStamp, choice: ApplyChoice, from: AppliedFrom) => LogEvent> = {
    result: (stamp, choice, { message }) =>
        resultEvent(stamp, {
            target: choice.element,
            degree: degreeOf(choice),
            option: choice.option,
            pc: choice.pc,
            ...(message !== undefined && { source: 'chat' as const, message }),
        }),
    complication: (stamp, { element, degree, option, pc }, { message }) =>
        complicationResolvedEvent(stamp, { complication: element, degree, option, pc, message }),
    opportunity: (stamp, { element, degree, option, pc }, { message }) =>
        opportunityResultEvent(stamp, { opportunity: element, degree, option, pc, message }),
    preparation: (stamp, choice, { message }) =>
        preparationResultEvent(stamp, {
            activity: choice.element,
            degree: degreeOf(choice),
            option: choice.option,
            pc: choice.pc,
            message,
        }),
};

/**
 * The outcome of the live event that claimed this message: the first one to carry it (the rules decline any later
 * one), read from the same flags the GM view's log shows.
 */
function appliedOutcome({ state, message }: ApplyInput): AppliedOutcome | undefined {
    if (message === undefined) return undefined;
    const entry = state.log.find(({ event }) => !event.undone && 'message' in event && event.message === message);
    if (!entry) return undefined;
    if (entry.missing) return 'orphaned';
    return entry.declined ? 'declined' : 'tookEffect';
}

/**
 * What applying a result would do, or undefined when the design has no such element, or no such option when one is
 * named: then a check message shows nothing. The macro API applies results the same way, with or without an option.
 */
export function applyChoice(input: ApplyInput): ApplyChoice | undefined {
    const found = findElement(input);
    const named = input.target.option;
    const option = named === undefined ? undefined : found?.options.find(({ id }) => id === named);
    if (!found || (named !== undefined && !option)) return undefined;
    const roller = input.members.some(({ id }) => id === input.actor) ? input.actor : undefined;
    const { pc, useGmView } = found.pcFor(roller);
    return {
        kind: found.kind,
        element: input.target.element,
        name: found.name,
        ...(option && { option: option.id }),
        optionName: option ? option.approach || option.id : '',
        ...(input.degree !== undefined && { degree: input.degree }),
        ...(pc !== undefined && { pc }),
        ...(found.kind === 'result' && input.degree !== undefined && { core: CORE_RESULTS[input.degree] }),
        optionEffects:
            option && input.degree !== undefined && isSuccess(input.degree)
                ? option.onSuccess.map((effect) => worded(effect, nameLookup(input)))
                : [],
        ...(appliedOutcome(input) && { applied: appliedOutcome(input) }),
        ...(useGmView && { useGmView }),
    };
}
