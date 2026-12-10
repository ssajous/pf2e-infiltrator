// What the Apply button on a check message does (spec section 11), worked out without Foundry so that it can be
// tested. The Foundry layer reads the message and appends the event.
import { CORE_RESULTS } from '../../rules/core-results';
import type { PartyMember } from '../../rules/party';
import type { ComplicationState, RunState } from '../../rules/reducer/state';
import { type RollOptionTarget, findRollOption } from '../../rules/roll-links';
import type { CheckOption } from '../../rules/schema/checks';
import { type Degree, degreeSchema } from '../../rules/schema/common';
import type { Complication } from '../../rules/schema/complications';
import type { Design } from '../../rules/schema/design';
import { hasFaced, isGroupScored, resultNeedsPc, resultPc } from '../gm-view/models/complication-rollers';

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
    /** What the message's module roll option names. */
    target: RollOptionTarget;
    /** pf2e's recorded outcome (`flags.pf2e.context.outcome`). */
    degree: Degree;
    /** The actor that rolled, from the message's speaker. */
    actor?: string;
    message: string;
}

/**
 * Which event Apply appends: a result on an obstacle (or on a complication with IP, worked on like one), the
 * resolution of a complication, an opportunity's result, or a preparation activity's result.
 */
export type ApplyKind = 'result' | 'complication' | 'opportunity' | 'preparation';

export interface ApplyChoice {
    kind: ApplyKind;
    element: string;
    name: string;
    option: string;
    /** The option's approach line, or its id when it has none. */
    optionName: string;
    degree: Degree;
    /** The PC who rolled, when the actor is a party member. */
    pc?: string;
    /** What the core result adds, for a result: IP on a success, AP on a failure. */
    core?: { ip: number; ap: number };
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

interface Found {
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

function findElement({ design, state, target }: ApplyInput): Found | undefined {
    const obstacle = design.obstacles.find(({ id }) => id === target.element);
    if (obstacle) {
        const individual = obstacle.scope === 'individual';
        const pcFor = (roller: string | undefined) =>
            roller === undefined && individual ? { useGmView: 'needsPc' as const } : anyone(roller);
        return { kind: 'result', name: obstacle.name, options: obstacle.options, pcFor };
    }
    const complication = design.complications.find(({ id }) => id === target.element);
    if (complication) {
        // With IP a complication is worked on like an obstacle, by anyone.
        if (complication.ip !== undefined)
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

export type AppliedOutcome = 'tookEffect' | 'declined' | 'orphaned';

/**
 * The outcome of the live event that claimed this message: the first one to carry it (the rules decline any later
 * one), read from the same flags the GM view's log shows.
 */
function appliedOutcome({ state, message }: ApplyInput): AppliedOutcome | undefined {
    const entry = state.log.find(({ event }) => !event.undone && 'message' in event && event.message === message);
    if (!entry) return undefined;
    if (entry.missing) return 'orphaned';
    return entry.declined ? 'declined' : 'tookEffect';
}

/** What Apply would do, or undefined when the design has no such element or option: then the message shows nothing. */
export function applyChoice(input: ApplyInput): ApplyChoice | undefined {
    const found = findElement(input);
    const option = found?.options.find(({ id }) => id === input.target.option);
    if (!found || !option) return undefined;
    const roller = input.members.some(({ id }) => id === input.actor) ? input.actor : undefined;
    const { pc, useGmView } = found.pcFor(roller);
    return {
        kind: found.kind,
        element: input.target.element,
        name: found.name,
        option: option.id,
        optionName: option.approach || option.id,
        degree: input.degree,
        ...(pc !== undefined && { pc }),
        ...(found.kind === 'result' && { core: CORE_RESULTS[input.degree] }),
        ...(appliedOutcome(input) && { applied: appliedOutcome(input) }),
        ...(useGmView && { useGmView }),
    };
}
