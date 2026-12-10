import type { Complication } from '../../../rules/schema/complications';
import type { Effect } from '../../../rules/schema/effects';
import { type Worded, worded } from './details';
import { type GmViewInput, type PcChip, chosenTrigger, pickedMember } from './input';
import { type NameOf, nameLookup } from './names';
import {
    hasFaced,
    isGroupScored,
    resultNeedsPc,
    resultPc,
    takesResultsLikeObstacle,
} from '../../../rules/complication-rollers';
import { edgePointNames } from './objectives';
import { coreResultOnComplication } from '../../../rules/core-results';
import {
    type DegreeEffect,
    type ResultLine,
    authoredResults,
    automaticTip,
    degreeEffects,
    resultTips,
    withAutomaticTip,
} from './results';
import type { Degree } from '../../../rules/schema/common';
import { type ShowControl, showControl } from './show';
import { type OptionRow, optionRows } from './options';

export interface ComplicationAttention {
    kind: 'complication';
    id: string;
    show: ShowControl;
    name: string;
    gmText: string;
    rollers: Complication['rollers']['kind'];
    /**
     * One PC: the chips name who it falls on. Every PC: pick a PC, then a result; `resolved` marks who has had theirs,
     * and their chip can no longer be picked.
     */
    pcs: (PcChip & { resolved: boolean; disabled: boolean })[];
    /** A result needs a PC: one PC still unnamed, or every PC with none picked. Never for one with no check. */
    needsPc: boolean;
    /** The PC the next result belongs to: the one it falls on, or the one picked. */
    pc?: string;
    options: OptionRow[];
    /** It has no check: resolving it applies its automatic result. */
    automatic: boolean;
    /** The event it waits on, '' for the opening of the run: its Dismiss names it (`actions/seen.ts`). */
    triggeredBy: string;
    /** For a complication with IP, worked on like an obstacle through results. */
    ip?: { earned: number; need: number };
    /** It takes results like an obstacle (`takesResultsLikeObstacle`), rather than a resolution. */
    takesResults: boolean;
    /** Its authored results, for the GM to read before pressing one, and what each degree button applies. */
    authored: ResultLine[];
    tips: Partial<Record<Degree, ResultLine>>;
    /** What each degree button says it does: the core result of one with IP, and the authored effects. */
    degreeEffects: Record<Degree, DegreeEffect>;
    /** The automatic result, for its button's tooltip. */
    automaticTip?: ResultLine;
    /** The names of the unspent Edge Points meant for a check on it. */
    edgePoints: string[];
    /** For a group-scored complication: how many PCs roll, each count of successes, and the one picked. */
    group?: { rollers: number; counts: number[]; selected: number };
}

interface TimerAttention {
    kind: 'timer';
    id: string;
    /** What its Apply and Dismiss name (`actions/seen.ts`): its status and the event that started it, '' for none. */
    status: 'fired';
    startedBy: string;
    name: string;
    gmText: string;
    /** What Apply does. */
    effects: Worded[];
}

interface OrphanAttention {
    kind: 'orphan';
    /** The event's id, so that it can be undone from here. */
    id: string;
    round: number;
    event: Worded;
    /** The id the design no longer has. */
    missing: string;
}

export type AttentionRow = ComplicationAttention | TimerAttention | OrphanAttention;

function complicationPcs(input: GmViewInput, complication: Complication): ComplicationAttention['pcs'] {
    const state = input.state.complications[complication.id];
    const kind = complication.rollers.kind;
    // Nobody rolls on a complication with no check, and one that blocks nobody has no one to mark either.
    const nobodyToName = complication.options.length === 0 && complication.blocks === 'none';
    if (isGroupScored(kind) || nobodyToName) return [];
    const picked = resultPc(kind, state, pickedMember(input.members, input.pickedPcs, complication.id));
    return input.members.map(({ id, name }) => {
        const faced = hasFaced(kind, state, id);
        return { id, name, picked: id === picked && !faced, resolved: state.resolvedPcs.includes(id), disabled: faced };
    });
}

const counts = (rollers: number): number[] => Array.from({ length: rollers + 1 }, (_, count) => count);

function complicationRow(input: GmViewInput, complication: Complication, name: NameOf): ComplicationAttention {
    const state = input.state.complications[complication.id];
    const pcs = complicationPcs(input, complication);
    const picked = pcs.find((chip) => chip.picked);
    const rollers = complication.rollers.kind;
    const tips = resultTips(complication, name);
    const hasIp = complication.ip !== undefined;
    return {
        kind: 'complication',
        id: complication.id,
        show: showControl(input, { kind: 'complication', id: complication.id }),
        name: complication.name,
        gmText: complication.gmText,
        rollers,
        pcs,
        // A complication with no check needs nobody named to apply its result.
        needsPc: resultNeedsPc(complication) && !picked,
        ...(picked && { pc: picked.id }),
        options: optionRows(complication.options, state.options),
        edgePoints: edgePointNames(input, state.usableEdgePoints),
        automatic: complication.options.length === 0,
        triggeredBy: state.active ? (state.triggeredBy ?? '') : '',
        ...(state.ip !== undefined && state.need !== undefined && { ip: { earned: state.ip, need: state.need } }),
        takesResults: takesResultsLikeObstacle(complication),
        authored: authoredResults(complication, name),
        tips,
        degreeEffects: degreeEffects((degree) => coreResultOnComplication(hasIp, degree), tips),
        ...withAutomaticTip(automaticTip(complication, name)),
        ...(isGroupScored(rollers) && {
            group: {
                rollers: input.members.length,
                counts: counts(input.members.length),
                selected: Math.min(input.groupSuccesses.get(complication.id) ?? 0, input.members.length),
            },
        }),
    };
}

/** Any complication of the design as its attention entry draws it, whether or not it waits. */
export function complicationModel(input: GmViewInput, id: string): ComplicationAttention | undefined {
    const complication = input.design.complications.find((candidate) => candidate.id === id);
    return complication && complicationRow(input, complication, nameLookup(input));
}

function timerRow(input: GmViewInput, timer: string, effects: Effect[], name: NameOf): TimerAttention | undefined {
    const design = input.design.timers.find(({ id }) => id === timer);
    const entry = input.state.timers[timer];
    if (!design || entry?.status !== 'fired') return undefined;
    return {
        kind: 'timer',
        id: timer,
        status: entry.status,
        startedBy: entry.startedBy ?? '',
        name: design.name,
        gmText: design.gmText,
        effects: effects.map((effect) => worded(effect, name)),
    };
}

/**
 * "Needs attention" (spec section 10): triggered complications and fired timers in the order they came up, then
 * events orphaned by a re-import.
 */
export function attentionModel(input: GmViewInput): AttentionRow[] {
    const name = nameLookup(input);
    const waiting = input.state.attention.flatMap((item): AttentionRow[] => {
        if (item.kind === 'timer') {
            const timer = timerRow(input, item.timer, item.effects, name);
            return timer ? [timer] : [];
        }
        const complication = input.design.complications.find(({ id }) => id === item.complication);
        return complication ? [complicationRow(input, complication, name)] : [];
    });
    const orphans = input.state.orphans.flatMap(({ event, round, missing }): OrphanAttention[] =>
        missing ? [{ kind: 'orphan', id: event.id, round, event: worded(event, name), missing: missing.id }] : [],
    );
    return [...waiting, ...orphans];
}

interface TriggerChoice {
    id: string;
    name: string;
    /** The one the GM picked, or the first when none is. */
    selected: boolean;
    /** It is waiting already: triggering it again by hand names its PC instead. */
    active: boolean;
}

/** Every complication, for the GM's button that triggers one by hand. */
export function triggerChoices({ design, state, triggerChoice }: GmViewInput): TriggerChoice[] {
    const chosen = chosenTrigger(design.complications, triggerChoice);
    return design.complications.map(({ id, name }) => ({
        id,
        name,
        selected: id === chosen,
        active: state.complications[id].active,
    }));
}

/** A timer the GM can start by hand: one that is idle, neither running nor fired. */
export interface TimerChoice {
    id: string;
    name: string;
    /** The one the GM picked, or the first when none is. */
    selected: boolean;
}

/** The idle timers, for the Start picker beside the trigger picker. */
export function idleTimerChoices({ design, state, timerChoice }: GmViewInput): TimerChoice[] {
    const idle = design.timers.filter(({ id }) => state.timers[id].status === 'idle');
    const chosen = chosenTrigger(idle, timerChoice);
    return idle.map(({ id, name }) => ({ id, name, selected: id === chosen }));
}

interface ActiveTimer {
    id: string;
    name: string;
    roundsLeft: number;
    /** The event that started it, '' for the opening of the run: its Cancel names it (`actions/seen.ts`). */
    startedBy: string;
}

/** Timers that are counting down. */
export function activeTimers({ design, state }: GmViewInput): ActiveTimer[] {
    return design.timers.flatMap(({ id, name }) => {
        const timer = state.timers[id];
        return timer.status === 'running'
            ? [{ id, name, roundsLeft: timer.roundsLeft, startedBy: timer.startedBy ?? '' }]
            : [];
    });
}
