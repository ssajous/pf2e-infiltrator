import type { ComplicationState, HeldEdgePoint, RunState } from '../../../rules/reducer/state';
import type { Complication } from '../../../rules/schema/complications';
import type { Obstacle } from '../../../rules/schema/obstacles';
import { hasFaced, isGroupScored, resultNeedsPc, resultPc } from './complication-rollers';
import type { Degree } from '../../../rules/schema/common';
import type { EdgePoint } from '../../../rules/schema/edge-points';
import type { GmViewInput, PcChip } from './input';
import { type NameOf, nameLookup } from './names';

/** Where a spent Edge Point's follow-up result can go: an obstacle, or a complication that is waiting. */
export interface FollowUpTarget {
    kind: 'obstacle' | 'complication';
    id: string;
    name: string;
    /** The PC the result is for, when it has one. */
    pc?: string;
    /** `kind:id:pc`, what the picker sends. */
    key: string;
    selected: boolean;
}

type Target = Omit<FollowUpTarget, 'key' | 'selected'>;

/**
 * Where the result can go, and for whom: the holder, or the PC a one-PC complication falls on. A target whose result
 * must name a PC and has none is left out (the GM applies it from the element itself), as is a group-scored
 * complication, which no single result resolves, and an every-PC one the holder has faced.
 */
function complicationTarget(complication: Complication, state: ComplicationState, holder?: string): Target[] {
    const rollers = complication.rollers.kind;
    if (isGroupScored(rollers)) return [];
    const pc = resultPc(rollers, state, holder);
    if (pc === undefined ? resultNeedsPc(complication) : hasFaced(rollers, state, pc)) return [];
    return [{ kind: 'complication', id: complication.id, name: complication.name, ...(pc !== undefined && { pc }) }];
}

function obstacleTarget({ id, name, scope }: Obstacle, holder?: string): Target[] {
    if (scope === 'individual' && holder === undefined) return [];
    return [{ kind: 'obstacle', id, name, ...(holder !== undefined && { pc: holder }) }];
}

/** An Edge Point as the GM sees it: everything players see, and the truth. */
export interface EdgePointRow {
    id: string;
    name: string;
    playerText: string;
    restriction?: string;
    kind: EdgePoint['kind'];
    poisoned: boolean;
    gmTruth: string;
    /** A leaky one's hidden cost, and when it is paid. */
    leaks?: { amount: number; when: 'gained' | 'spent' };
    /** The PCs to pick a holder from, the holder picked. */
    holders: PcChip[];
    /** The holder's id and name. */
    holder?: string;
    holderName?: string;
    spent: boolean;
    /** Whom its truth was revealed to: everyone, or the PCs it was revealed to by name. Absent until a reveal. */
    revealedTo?: { everyone: true } | { pcs: string };
    /**
     * The open obstacles and waiting complications its restriction names, by name. A hint, never a block. Empty for
     * one with no named targets, which is meant for any of them.
     */
    usableOn: string[];
    /** Once spent: the result to apply next and where it can go. Absent for a dud, or before it is spent. */
    followUp?: { degree: Degree; targets: FollowUpTarget[]; selectedKey?: string };
}

/** An obstacle the party is working on: open, neither locked, closed nor overcome. */
const isWorkable = (state: RunState, obstacle: string): boolean => state.obstacles[obstacle].status === 'open';

/**
 * The obstacles and waiting complications a spent Edge Point's follow-up can land on, waiting complications first,
 * with the one the GM picked (or the only one) selected.
 */
function followUpTargets(
    { design, state, followUpTargets: picks }: GmViewInput,
    held: HeldEdgePoint,
): FollowUpTarget[] {
    const targets = held.edgePoint.restriction?.targets ?? [];
    const allowed = (id: string) => targets.length === 0 || targets.includes(id);
    const complications = design.complications
        .filter(({ id }) => allowed(id) && state.complications[id].active)
        .flatMap((complication) => complicationTarget(complication, state.complications[complication.id], held.holder));
    const obstacles = design.obstacles
        .filter(({ id }) => allowed(id) && isWorkable(state, id))
        .flatMap((obstacle) => obstacleTarget(obstacle, held.holder));
    const all = [...complications, ...obstacles].map((target) => ({
        ...target,
        key: [target.kind, target.id, target.pc ?? ''].join(':'),
    }));
    // A lone target needs no pick. Among several, nothing is picked until the GM picks, so the target can never
    // change under the GM when a complication starts waiting.
    const lone = all.length === 1 ? all[0].key : undefined;
    const picked = all.some(({ key }) => key === picks.get(held.id)) ? picks.get(held.id) : lone;
    return all.map((target) => ({ ...target, selected: target.key === picked }));
}

/** Names of the open obstacles and waiting complications whose `usableEdgePoints` list this Edge Point. */
function usableOn({ design, state }: GmViewInput, id: string): string[] {
    const obstacles = design.obstacles.filter(
        (obstacle) => isWorkable(state, obstacle.id) && state.obstacles[obstacle.id].usableEdgePoints.includes(id),
    );
    const complications = design.complications.filter(
        (complication) =>
            state.complications[complication.id].active &&
            state.complications[complication.id].usableEdgePoints.includes(id),
    );
    return [...complications, ...obstacles].map(({ name }) => name);
}

function followUpOf(input: GmViewInput, held: HeldEdgePoint, degree: Degree): EdgePointRow['followUp'] {
    const targets = followUpTargets(input, held);
    const selected = targets.find((target) => target.selected);
    return { degree, targets, ...(selected && { selectedKey: selected.key }) };
}

const revealedTo = (to: 'everyone' | string[], name: NameOf): NonNullable<EdgePointRow['revealedTo']> =>
    to === 'everyone' ? { everyone: true } : { pcs: to.map(name).join(', ') };

function edgePointRow(input: GmViewInput, held: HeldEdgePoint, name: NameOf): EdgePointRow {
    const { edgePoint } = held;
    return {
        id: held.id,
        name: edgePoint.name,
        playerText: edgePoint.playerText,
        ...(edgePoint.restriction && { restriction: edgePoint.restriction.text }),
        kind: edgePoint.kind,
        poisoned: held.poisoned,
        gmTruth: edgePoint.gmTruth,
        ...(edgePoint.kind === 'leaky' && { leaks: edgePoint.hiddenAp }),
        holders: input.members.map(({ id, name: pcName }) => ({ id, name: pcName, picked: id === held.holder })),
        ...(held.holder !== undefined && { holder: held.holder, holderName: name(held.holder) }),
        spent: held.spent,
        ...(held.revealedTo && { revealedTo: revealedTo(held.revealedTo, name) }),
        usableOn: held.spent || !edgePoint.restriction?.targets.length ? [] : usableOn(input, held.id),
        ...(held.spent &&
            held.suggests &&
            !input.followedUp.has(held.id) && { followUp: followUpOf(input, held, held.suggests) }),
    };
}

/** The Edge Points the party holds, in the order they were granted, spent ones included. */
export function edgePointsModel(input: GmViewInput): EdgePointRow[] {
    const name = nameLookup(input);
    return input.state.edgePoints.map((held) => edgePointRow(input, held, name));
}

export interface LibraryRow {
    id: string;
    name: string;
    kind: EdgePoint['kind'];
    playerText: string;
    gmTruth: string;
    restriction?: string;
    /** The PCs to give the next grant to; none picked grants it to the party. */
    holders: PcChip[];
}

/** The design's Edge Point library, which the GM grants from in one click. */
export function libraryModel({ design, members, libraryHolders }: GmViewInput): LibraryRow[] {
    return design.edgeLibrary.map(({ id, name, kind, playerText, gmTruth, restriction }) => ({
        id,
        name,
        kind,
        playerText,
        gmTruth,
        ...(restriction && { restriction: restriction.text }),
        holders: members.map((pc) => ({ id: pc.id, name: pc.name, picked: pc.id === libraryHolders.get(id) })),
    }));
}

/** An Edge Point the design's library holds, as a grant copies it: everything but its library id. */
export function libraryEdgePoint(input: Pick<GmViewInput, 'design'>, id: string): EdgePoint | undefined {
    const entry = input.design.edgeLibrary.find((candidate) => candidate.id === id);
    if (!entry) return undefined;
    const { id: libraryId, ...edgePoint } = entry;
    return edgePoint;
}
