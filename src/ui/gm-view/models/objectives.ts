import { conditionParts } from '../../../rules/conditions';
import type { Condition } from '../../../rules/schema/conditions';
import type { Objective } from '../../../rules/schema/objectives';
import type { Obstacle } from '../../../rules/schema/obstacles';
import { type GmViewInput, type PcChip, namedOptionOf, pickedMember } from './input';
import { type Worded, worded } from './details';
import { type NameOf, nameLookup } from './names';
import { CORE_RESULTS } from '../../../rules/core-results';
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
import { type OptionRow, optionRows } from './options';
import { type ShowControl, showControl } from './show';

interface FlagToggle {
    id: string;
    label: string;
    value: boolean;
}

type LockRow = { by: 'requirements'; text: string } | { by: 'order'; after: string };

interface ObstaclePcChip extends PcChip {
    ip: number;
    done: boolean;
    /** A waiting complication keeps this PC from working on obstacles. */
    blocked: boolean;
    /** The waiting complications that hold the PC up, by name. */
    blockedBy?: string;
}

export interface ObstacleRow {
    id: string;
    name: string;
    /** The results its author wrote beyond the core result, and what each degree button applies with them. */
    authored: ResultLine[];
    tips: Partial<Record<Degree, ResultLine>>;
    /** What each degree button says it does: the core result, and the authored effects. */
    degreeEffects: Record<Degree, DegreeEffect>;
    /** The automatic result, for its button's tooltip. */
    automaticTip?: ResultLine;
    status: 'locked' | 'open' | 'overcome' | 'closed';
    /** Locked or closed: its result buttons stay live but look subdued, so a misclick is visible (spec section 2). */
    subdued: boolean;
    lock?: LockRow;
    /** The GM marked it overcome. Only a mark can be cleared; one overcome through play stays so. */
    marked: boolean;
    /** The group's pool. Absent for an individual obstacle, whose IP is each PC's, in `pcs`. */
    ip?: number;
    /** The IP it needs: from the pool, or from each PC on an individual obstacle. */
    need: number;
    individual: boolean;
    pcs: ObstaclePcChip[];
    /**
     * An individual obstacle's results and IP belong to one PC, and the rules ignore them without one, so its
     * controls wait until a party member is picked.
     */
    needsPc: boolean;
    show: ShowControl;
    gmText: string;
    /** Rich text from the design. */
    twists: string;
    payoff: string;
    options: OptionRow[];
    /** The option named for the next result, if the GM picked one. */
    namedOption?: string;
    /** Options whose `onSuccess` effects may be owed, from a success that named no option. */
    pending: { id: string; approach: string; effects: Worded[] }[];
    /** The flags its requirements, its closing condition and its `autoComplete` read, with their values. */
    gates: FlagToggle[];
    /** The names of the unspent Edge Points meant for a check here. A hint, never a block. */
    edgePoints: string[];
}

export interface ObjectiveRow {
    id: string;
    /** For an `eachPcAnyOne` objective, which has a card of its own. */
    show?: ShowControl;
    name: string;
    gmText: string;
    hidden: boolean;
    complete: boolean;
    /** The GM marked it complete. Only a mark can be cleared; one complete through play stays so. */
    marked: boolean;
    skipped: boolean;
    /** In the unit of `completion`: obstacles, IP with off-card progress, or PCs. */
    progress: number;
    target: number;
    completion: Objective['completion']['kind'];
    offCard: number;
    /**
     * For `eachPcAnyOne`: each PC, whether they are done, and whether by the GM's mark. Only a mark can be cleared;
     * a PC done through play stays done.
     */
    pcs: (PcChip & { done: boolean; marked: boolean })[];
    obstacles: ObstacleRow[];
}

/** The flags a set of conditions reads, each once, in the order they are first read. */
function flagsRead(input: GmViewInput, conditions: (Condition | undefined)[]): FlagToggle[] {
    const ids = new Set(
        conditions.flatMap((condition) =>
            condition ? conditionParts(condition).flatMap((part) => (part.kind === 'flag' ? [part.flag] : [])) : [],
        ),
    );
    return flagsModel(input).filter(({ id }) => ids.has(id));
}

function lockOf(input: GmViewInput, obstacle: Obstacle, name: NameOf): LockRow | undefined {
    const lock = input.state.obstacles[obstacle.id].lock;
    if (!lock) return undefined;
    return lock.by === 'order'
        ? { by: 'order', after: name(lock.after) }
        : { by: 'requirements', text: obstacle.requirements.text };
}

/** The names of held Edge Points, by their ids. */
export function edgePointNames({ state }: GmViewInput, ids: readonly string[]): string[] {
    return state.edgePoints.filter(({ id }) => ids.includes(id)).map(({ edgePoint }) => edgePoint.name);
}

/** The waiting complications that block each PC, by name. */
type Blocking = Map<string, string[]>;

/** Which waiting complications block each PC: a PC blocked by none is not listed. */
export function blockingComplications({ design, state }: GmViewInput): Blocking {
    const blocking = new Map<string, string[]>();
    for (const { id, name } of design.complications) {
        const { active, blocked } = state.complications[id];
        if (!active) continue;
        for (const pc of blocked) blocking.set(pc, [...(blocking.get(pc) ?? []), name]);
    }
    return blocking;
}

/** A PC's blocked mark: whether a waiting complication holds them up, and which, for a tooltip. */
export function blockedBy(blocking: Map<string, string[]>, pc: string): { blocked: boolean; blockedBy?: string } {
    const names = blocking.get(pc);
    return names ? { blocked: true, blockedBy: names.join(', ') } : { blocked: false };
}

function obstaclePcs(input: GmViewInput, obstacle: Obstacle, blocking: Blocking): ObstaclePcChip[] {
    const state = input.state.obstacles[obstacle.id];
    if (state.scope !== 'individual') return [];
    const picked = pickedMember(input.members, input.pickedPcs, obstacle.id);
    return input.members.map(({ id, name }) => ({
        id,
        name,
        picked: id === picked,
        ip: state.pcs[id]?.ip ?? 0,
        done: state.pcs[id]?.done ?? false,
        ...blockedBy(blocking, id),
    }));
}

function obstacleRow(input: GmViewInput, obstacle: Obstacle, name: NameOf, blocking: Blocking): ObstacleRow {
    const state = input.state.obstacles[obstacle.id];
    const individual = state.scope === 'individual';
    const pcs = obstaclePcs(input, obstacle, blocking);
    const lock = lockOf(input, obstacle, name);
    const named = namedOptionOf(obstacle.options, input.namedOptions, obstacle.id);
    const tips = resultTips(obstacle, name);
    return {
        id: obstacle.id,
        name: obstacle.name,
        status: state.status,
        subdued: state.status === 'locked' || state.status === 'closed',
        ...(lock && { lock }),
        marked: state.marked,
        ...(state.ip !== undefined && { ip: state.ip }),
        need: state.need,
        individual,
        pcs,
        needsPc: individual && !pcs.some(({ picked }) => picked),
        show: showControl(input, { kind: 'obstacle', id: obstacle.id }),
        gmText: obstacle.gmText,
        twists: obstacle.twists,
        payoff: obstacle.payoff,
        options: optionRows(obstacle.options, state.options),
        ...(named !== undefined && { namedOption: named }),
        pending: state.pendingOptionEffects.flatMap((id) =>
            obstacle.options
                .filter((option) => option.id === id)
                .map(({ approach, onSuccess }) => ({
                    id,
                    approach,
                    effects: onSuccess.map((effect) => worded(effect, name)),
                })),
        ),
        gates: flagsRead(input, [obstacle.requirements.condition, obstacle.closedWhen, obstacle.autoComplete?.when]),
        edgePoints: edgePointNames(input, state.usableEdgePoints),
        authored: authoredResults(obstacle, name),
        tips,
        degreeEffects: degreeEffects((degree) => CORE_RESULTS[degree], tips),
        ...withAutomaticTip(automaticTip(obstacle, name)),
    };
}

function objectivePcs(input: GmViewInput, objective: Objective): ObjectiveRow['pcs'] {
    if (objective.completion.kind !== 'eachPcAnyOne') return [];
    const { pcs: done, markedPcs } = input.state.objectives[objective.id];
    return input.members.map(({ id, name }) => ({
        id,
        name,
        picked: false,
        done: done[id] ?? false,
        marked: markedPcs.includes(id),
    }));
}

function objectiveRow(input: GmViewInput, objective: Objective, name: NameOf, blocking: Blocking): ObjectiveRow {
    const state = input.state.objectives[objective.id];
    const obstacles = objective.obstacles.flatMap(
        (id) => input.design.obstacles.find((obstacle) => obstacle.id === id) ?? [],
    );
    return {
        id: objective.id,
        name: objective.name,
        gmText: objective.gmText,
        hidden: state.hidden,
        complete: state.complete,
        marked: state.marked,
        skipped: state.skipped,
        progress: state.progress,
        target: state.target,
        completion: objective.completion.kind,
        offCard: state.offCard,
        pcs: objectivePcs(input, objective),
        obstacles: obstacles.map((obstacle) => obstacleRow(input, obstacle, name, blocking)),
        // Only an objective each PC completes on their own has a card (spec section 9).
        ...(objective.completion.kind === 'eachPcAnyOne' && {
            show: showControl(input, { kind: 'objective', id: objective.id }),
        }),
    };
}

/** The objectives in the design's order, each with its obstacles in order. */
export function objectivesModel(input: GmViewInput): ObjectiveRow[] {
    const name = nameLookup(input);
    // Worked out once for every obstacle's chips.
    const blocking = blockingComplications(input);
    return input.design.objectives.map((objective) => objectiveRow(input, objective, name, blocking));
}

/** Every flag of the design, once, with its value. */
export function flagsModel({ design, state }: GmViewInput): FlagToggle[] {
    return design.flags.map(({ id, label }) => ({ id, label, value: state.flags[id] ?? false }));
}
