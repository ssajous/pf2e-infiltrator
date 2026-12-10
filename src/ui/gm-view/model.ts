// What the GM view shows, worked out without Foundry so that it can be tested. Each part of the window has its own
// builder, so a later part is one more builder and one more template.
import { type ElementMappers, mapElements } from '../../rules/elements';
import type { PartyMember } from '../../rules/party';
import type { LogEntry, ObstacleState, RunState } from '../../rules/reducer/state';
import type { CardSubject } from '../../rules/schema/card';
import type { Design } from '../../rules/schema/design';
import type { ApPool } from '../../rules/schema/effects';
import type { EventKind } from '../../rules/schema/events';
import type { Objective } from '../../rules/schema/objectives';
import type { Obstacle } from '../../rules/schema/obstacles';

export interface GmViewInput {
    design: Design;
    state: RunState;
    /** The PCs. Empty when there is no party. */
    members: PartyMember[];
    partyFound: boolean;
    /** The cards players can see now. */
    shown: CardSubject[];
    /** The PC the GM picked on each individual obstacle, by obstacle id. */
    pickedPcs: ReadonlyMap<string, string>;
}

/** What a design calls each element, by id. Thresholds and extra days have no name of their own. */
const NAMES: ElementMappers<[string, string]> = {
    flag: ({ id, label }) => [id, label],
    startOption: ({ id, label }) => [id, label],
    band: ({ id, name }) => [id, name],
    threshold: ({ id }) => [id, id],
    reason: ({ id, label }) => [id, label],
    objective: ({ id, name }) => [id, name],
    obstacle: ({ id, name }) => [id, name],
    complication: ({ id, name }) => [id, name],
    opportunity: ({ id, name }) => [id, name],
    timer: ({ id, name }) => [id, name],
    edgePoint: ({ id, name }) => [id, name],
    extraDay: ({ id }) => [id, id],
    activity: ({ id, name }) => [id, name],
};

function nameLookup({ design, members }: GmViewInput): (id: string) => string {
    const names = new Map([
        ...mapElements(design, NAMES),
        ...members.map(({ id, name }): [string, string] => [id, name]),
    ]);
    return (id) => names.get(id) ?? id;
}

export interface StatusModel {
    round: number;
    ap: Record<ApPool, number>;
    totalAp: number;
    failAt: number;
    /** The name of the band in force. Absent below a first threshold that starts above 0. */
    band?: string;
    dcIncrease: number;
    noParty: boolean;
}

export function statusModel(input: GmViewInput): StatusModel {
    const { state, partyFound } = input;
    const name = nameLookup(input);
    const { awareness } = state;
    return {
        round: state.round,
        ap: { visible: state.ap.visible, hidden: state.ap.hidden },
        totalAp: state.ap.total,
        failAt: awareness.failAt,
        ...(awareness.band !== undefined && { band: name(awareness.band) }),
        dcIncrease: awareness.dcIncrease,
        noParty: !partyFound,
    };
}

export interface PcChip {
    id: string;
    name: string;
    ip: number;
    done: boolean;
    picked: boolean;
}

export interface ObstacleRow {
    id: string;
    name: string;
    status: ObstacleState['status'];
    /** For an obstacle locked behind an earlier one, that obstacle's name. */
    lockedAfter?: string;
    /** The group's pool. Absent for an individual obstacle, whose IP is each PC's, in `pcs`. */
    ip?: number;
    /** The IP it needs: from the pool, or from each PC on an individual obstacle. */
    need: number;
    individual: boolean;
    /** For an individual obstacle, each PC and whether they are done. */
    pcs: PcChip[];
    /**
     * An individual obstacle's results and IP belong to one PC, and the rules ignore them without one, so its
     * controls wait until a party member is picked.
     */
    needsPc: boolean;
    shown: boolean;
}

export interface ObjectiveRow {
    id: string;
    name: string;
    hidden: boolean;
    complete: boolean;
    skipped: boolean;
    progress: number;
    target: number;
    obstacles: ObstacleRow[];
}

function obstacleRow(input: GmViewInput, obstacle: Obstacle, name: (id: string) => string): ObstacleRow {
    const state = input.state.obstacles[obstacle.id];
    const picked = input.pickedPcs.get(obstacle.id);
    const individual = state.scope === 'individual';
    const pickedMember = input.members.some(({ id }) => id === picked);
    return {
        id: obstacle.id,
        name: obstacle.name,
        status: state.status,
        ...(state.lock?.by === 'order' && { lockedAfter: name(state.lock.after) }),
        ...(state.ip !== undefined && { ip: state.ip }),
        need: state.need,
        individual,
        pcs: individual
            ? input.members.map(({ id, name: pcName }) => ({
                  id,
                  name: pcName,
                  ip: state.pcs[id]?.ip ?? 0,
                  done: state.pcs[id]?.done ?? false,
                  picked: id === picked,
              }))
            : [],
        needsPc: individual && !pickedMember,
        shown: input.shown.some((card) => card.kind === 'obstacle' && card.id === obstacle.id),
    };
}

function objectiveRow(input: GmViewInput, objective: Objective, name: (id: string) => string): ObjectiveRow {
    const state = input.state.objectives[objective.id];
    const obstacles = objective.obstacles.flatMap(
        (id) => input.design.obstacles.find((obstacle) => obstacle.id === id) ?? [],
    );
    return {
        id: objective.id,
        name: objective.name,
        hidden: objective.hidden,
        complete: state.complete,
        skipped: state.skipped,
        progress: state.progress,
        target: state.target,
        obstacles: obstacles.map((obstacle) => obstacleRow(input, obstacle, name)),
    };
}

/** The objectives in the design's order, each with its obstacles in order. */
export function objectivesModel(input: GmViewInput): ObjectiveRow[] {
    const name = nameLookup(input);
    return input.design.objectives.map((objective) => objectiveRow(input, objective, name));
}

/** Event fields that hold the id of a design element or a PC, which the log shows by name. */
const NAMED_FIELDS = new Set([
    'target',
    'obstacle',
    'objective',
    'reason',
    'flag',
    'band',
    'startOption',
    'complication',
    'opportunity',
    'activity',
    'timer',
    'pc',
]);

/** Event fields every event has, which the log shows elsewhere or not at all. */
const STAMP_FIELDS = new Set(['id', 'seq', 'time', 'user', 'undone', 'kind']);

export type EventDetail = string | number | boolean;

export interface LogRow {
    id: string;
    kind: EventKind;
    round: number;
    undone: boolean;
    /** The event points at an id the design no longer has, so it had no effect. */
    orphaned: boolean;
    /** The event's own fields, with ids replaced by names. */
    details: Record<string, EventDetail>;
}

function eventDetails(entry: LogEntry, name: (id: string) => string): Record<string, EventDetail> {
    const fields = Object.entries(entry.event).filter(([field]) => !STAMP_FIELDS.has(field));
    return Object.fromEntries(
        fields.flatMap(([field, value]): [string, EventDetail][] => {
            if (typeof value === 'string') return [[field, NAMED_FIELDS.has(field) ? name(value) : value]];
            if (typeof value === 'number' || typeof value === 'boolean') return [[field, value]];
            return [];
        }),
    );
}

/** Every event, newest first, undone ones included, so that each can be undone or taken back. */
export function logModel(input: GmViewInput): LogRow[] {
    const name = nameLookup(input);
    return input.state.log
        .map((entry) => ({
            id: entry.event.id,
            kind: entry.event.kind,
            round: entry.round,
            undone: entry.event.undone,
            orphaned: entry.missing !== undefined,
            details: eventDetails(entry, name),
        }))
        .reverse();
}
