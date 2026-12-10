import { unspent } from '../../../rules/edge-points';
import { activeTimers, attentionModel } from './attention';
import { designCheckModel } from './design-check';
import { improvisedModel } from './improvised';
import type { GmViewInput } from './input';
import { remindersModel } from './log';
import { objectivesModel } from './objectives';
import { shownCardsModel } from './show';

/** The kinds that are one item each of many, told apart by id. */
const ID_KINDS = ['complication', 'timer', 'orphan', 'objective', 'obstacle', 'opportunity', 'improvised'] as const;
/** The kinds that are one pane for the whole run, with no id. */
const RUN_KINDS = ['awareness', 'edgePoints', 'timers', 'flags', 'shown', 'designCheck', 'log'] as const;

/** The things the focus pane can show: one list row each, and one kind per kind of pane. */
export type FocusKind = (typeof ID_KINDS)[number] | (typeof RUN_KINDS)[number];

const isIn =
    <Kind extends string>(kinds: readonly Kind[]) =>
    (text: string): text is Kind =>
        (kinds as readonly string[]).includes(text);
const isIdKind = isIn(ID_KINDS);
const isRunKind = isIn(RUN_KINDS);

export interface FocusKey {
    kind: FocusKind;
    id?: string;
}

export interface FocusRow {
    key: string;
    kind: FocusKind;
    id?: string;
    /** The element's own name. Empty for the run's rows, which a later part words from the language file. */
    name: string;
    /** The state's own token (an obstacle's status, `waiting`, `fired`, `running`, `available`), worded later. */
    status: string;
    current: boolean;
    detail: Record<string, string | number>;
}

export interface FocusGroup {
    id: string;
    heading?: FocusRow;
    count?: number;
    collapsed: boolean;
    rows: FocusRow[];
    adds?: 'newImprovisedCheck';
}

export function focusKeyText({ kind, id }: FocusKey): string {
    return id === undefined ? kind : `${kind}:${id}`;
}

/** Ids may hold a colon, so only the first one splits. */
export function parseFocusKey(text: string): FocusKey | undefined {
    const split = text.indexOf(':');
    if (split < 0) return isRunKind(text) ? { kind: text } : undefined;
    const kind = text.slice(0, split);
    const id = text.slice(split + 1);
    return isIdKind(kind) && id ? { kind, id } : undefined;
}

function row(
    kind: FocusKind,
    id: string | undefined,
    name: string,
    status: string,
    detail: FocusRow['detail'] = {},
): FocusRow {
    const key = focusKeyText({ kind, ...(id !== undefined && { id }) });
    return { key, kind, ...(id !== undefined && { id }), name, status, current: false, detail };
}

function needsRows(input: GmViewInput): FocusRow[] {
    return attentionModel(input).map((item) => {
        if (item.kind === 'orphan') return row('orphan', item.id, item.missing, 'orphaned');
        return row(item.kind, item.id, item.name, item.kind === 'timer' ? item.status : 'waiting');
    });
}

/** A complication's state in words' terms: waiting for the GM, resolved at least once, or not yet come up. */
export function complicationStatus({ active, timesResolved }: { active: boolean; timesResolved: number }): string {
    if (active) return 'waiting';
    return timesResolved > 0 ? 'resolved' : 'idle';
}

function objectiveGroups(input: GmViewInput): FocusGroup[] {
    return objectivesModel(input).map((objective) => {
        const status = objective.complete ? 'complete' : objective.skipped ? 'skipped' : 'open';
        const heading = row('objective', objective.id, objective.name, status, {
            progress: objective.progress,
            target: objective.target,
            hidden: objective.hidden ? 1 : 0,
        });
        const rows = objective.obstacles.map((obstacle) =>
            row('obstacle', obstacle.id, obstacle.name, obstacle.status, {
                ...(obstacle.ip !== undefined && { ip: obstacle.ip }),
                need: obstacle.need,
            }),
        );
        return { id: `objective:${objective.id}`, heading, collapsed: objective.complete, rows };
    });
}

function runRows(input: GmViewInput): FocusRow[] {
    return [
        row('awareness', undefined, '', ''),
        row('edgePoints', undefined, '', '', { held: unspent(input.state.edgePoints).length }),
        row('timers', undefined, '', '', { running: activeTimers(input).length }),
        row('flags', undefined, '', '', { count: input.design.flags.length }),
        row('shown', undefined, '', '', { count: shownCardsModel(input).length }),
        row('designCheck', undefined, '', '', { warnings: designCheckModel(input).warnings.length }),
        row('log', undefined, '', '', { reminders: remindersModel(input).length }),
    ];
}

function groupOf(id: string, rows: FocusRow[], extra: Partial<FocusGroup> = {}): FocusGroup {
    return { id, collapsed: false, rows, ...extra };
}

/** Every group with every row: the list's collapsing is applied on top, and what exists is read from here. */
function allGroups(input: GmViewInput): FocusGroup[] {
    const needs = needsRows(input);
    return [
        ...(needs.length > 0 ? [groupOf('needs', needs, { count: needs.length })] : []),
        ...objectiveGroups(input),
        groupOf(
            'opportunities',
            input.design.opportunities.map(({ id, name }) =>
                row('opportunity', id, name, input.state.opportunities[id].available ? 'available' : 'unavailable'),
            ),
        ),
        groupOf(
            'complications',
            input.design.complications.map(({ id, name }) =>
                row('complication', id, name, complicationStatus(input.state.complications[id])),
            ),
        ),
        groupOf(
            'improvised',
            improvisedModel(input).map(({ id, name, tally }) => row('improvised', id, name, '', tally)),
            { adds: 'newImprovisedCheck' },
        ),
        groupOf('run', runRows(input)),
    ];
}

const rowsIn = (group: FocusGroup): FocusRow[] => [...(group.heading ? [group.heading] : []), ...group.rows];

/** The item's row as the list would draw it with every group open, or undefined when the run has no such item. */
export function focusRow(input: GmViewInput, key: FocusKey): FocusRow | undefined {
    const text = focusKeyText(key);
    return allGroups(input)
        .flatMap(rowsIn)
        .find((candidate) => candidate.key === text);
}

const exists = (input: GmViewInput, key: FocusKey): boolean => focusRow(input, key) !== undefined;

/** Whether the item is in Needs you now: a waiting complication, a fired timer or an orphaned event. */
export function isWaiting(input: GmViewInput, key: FocusKey): boolean {
    const text = focusKeyText(key);
    return needsRows(input).some((candidate) => candidate.key === text);
}

/**
 * The groups of the list, in the design's order. A complete objective starts collapsed, and a toggle (by group id)
 * flips whatever a group starts as.
 */
export function focusGroups(
    input: GmViewInput,
    focused: FocusKey,
    collapsedToggles: ReadonlySet<string>,
): FocusGroup[] {
    const focusedText = focusKeyText(focused);
    const mark = (candidate: FocusRow): FocusRow => ({ ...candidate, current: candidate.key === focusedText });
    return allGroups(input).map((group) => {
        const collapsed = group.collapsed !== collapsedToggles.has(group.id);
        return {
            ...group,
            collapsed,
            ...(group.heading && { heading: mark(group.heading) }),
            rows: collapsed ? [] : group.rows.map(mark),
        };
    });
}

function firstNeed(input: GmViewInput): FocusKey | undefined {
    const [first] = needsRows(input);
    return first && { kind: first.kind, ...(first.id !== undefined && { id: first.id }) };
}

function firstOpenObstacle(input: GmViewInput): FocusKey | undefined {
    const objective = objectivesModel(input).find(({ complete, skipped }) => !complete && !skipped);
    const obstacle = objective?.obstacles.find(({ status }) => status === 'open');
    return obstacle && { kind: 'obstacle', id: obstacle.id };
}

/** Where focus starts: what waits for the GM, else the work in front of the party, else the log. */
export function initialFocus(input: GmViewInput): FocusKey {
    return firstNeed(input) ?? firstOpenObstacle(input) ?? { kind: 'log' };
}

/** The focus kept while the run changes, or the start when the design lost it. */
export function resolveFocus(input: GmViewInput, wanted: FocusKey | undefined): { key: FocusKey; lost: boolean } {
    if (!wanted) return { key: initialFocus(input), lost: false };
    return exists(input, wanted) ? { key: wanted, lost: false } : { key: initialFocus(input), lost: true };
}

/** The item focused before, while the run still has it, else the rules' pick. */
const previousOrStart = (input: GmViewInput, previous: FocusKey | undefined): FocusKey =>
    previous && exists(input, previous) ? previous : initialFocus(input);

/** Where focus goes after a Needs you item is resolved from its own pane. */
export function focusAfterResolve(input: GmViewInput, previous: FocusKey | undefined): FocusKey {
    return firstNeed(input) ?? previousOrStart(input, previous);
}

/** What a window remembers of its focus between renders (spec 5.6). None of it is stored with the run. */
export interface FocusMemory {
    focused?: FocusKey;
    /** A Needs you item the GM resolved from its own pane: once it stops waiting, focus moves on. */
    resolvedFromFocus?: FocusKey;
    /**
     * An item the GM removed from its own pane (an improvised check, which never waits): once it is gone, focus goes
     * back rather than saying the item was lost.
     */
    removedFromFocus?: FocusKey;
    /** The last item focused that was not a Needs you item, where focus goes back once nothing waits. */
    beforeNeeds?: FocusKey;
}

/**
 * The focus for this render: the rules' pick the first time, then whatever the GM chose, kept while the run changes
 * (a lost item stays, so its pane can say so). Once an item the GM resolved from its pane stops waiting, focus moves
 * on; once one the GM removed from its pane is gone, focus goes back to the item before it.
 */
export function settleFocus(input: GmViewInput, memory: FocusMemory): FocusMemory {
    const { focused, resolvedFromFocus, removedFromFocus, beforeNeeds } = memory;
    const kept = beforeNeeds && { beforeNeeds };
    if (resolvedFromFocus && !isWaiting(input, resolvedFromFocus))
        return { focused: focusAfterResolve(input, beforeNeeds), ...kept };
    if (removedFromFocus && !exists(input, removedFromFocus))
        return { focused: previousOrStart(input, beforeNeeds), ...kept };
    return { ...memory, focused: focused ?? initialFocus(input) };
}

/** The GM focuses an item: a resolve in progress is dropped, and an item left that did not wait is remembered. */
export function moveFocus(input: GmViewInput, memory: FocusMemory, key: FocusKey): FocusMemory {
    const leaving = memory.focused;
    const beforeNeeds = leaving && !isWaiting(input, leaving) ? leaving : memory.beforeNeeds;
    return { focused: key, ...(beforeNeeds && { beforeNeeds }) };
}
