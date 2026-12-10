import type { Change } from '../../../rules/reducer/state';
import type { Effect } from '../../../rules/schema/effects';
import type { LogEvent } from '../../../rules/schema/events';
import { type NameOf, optionKey } from './names';

export type Detail = string | number | boolean;

/** How a field of an event, a change or an effect is shown. */
type FieldRole = 'name' | 'option' | 'plain' | 'skip';

type FieldOf<Record> = Record extends unknown ? keyof Record : never;

/**
 * Every field any event, change or effect can carry, and how the GM reads it: `name` holds the id of a design
 * element, a PC, a held Edge Point or an improvised check, shown by its name; `option` is shown by the option's approach line; `plain` is
 * shown as it is (or worded from a fixed list); `skip` says nothing about what happened. Typed over every field, so
 * a field the rules add fails to compile here until it is given a role.
 */
const FIELD_ROLES: Record<FieldOf<LogEvent | Change | Effect>, FieldRole> = {
    id: 'skip',
    seq: 'skip',
    time: 'skip',
    user: 'skip',
    undone: 'skip',
    kind: 'skip',
    message: 'skip',
    granted: 'skip',
    source: 'skip',
    startOption: 'name',
    target: 'name',
    obstacle: 'name',
    objective: 'name',
    reason: 'name',
    flag: 'name',
    band: 'name',
    threshold: 'name',
    complication: 'name',
    opportunity: 'name',
    activity: 'name',
    timer: 'name',
    edgePoint: 'name',
    libraryId: 'name',
    pc: 'name',
    holder: 'name',
    extraDay: 'name',
    option: 'option',
    phase: 'plain',
    degree: 'plain',
    amount: 'plain',
    pool: 'plain',
    marked: 'plain',
    paused: 'plain',
    value: 'plain',
    hidden: 'plain',
    to: 'plain',
    successes: 'plain',
    rollers: 'plain',
    round: 'plain',
    text: 'plain',
    triggeredBy: 'skip',
    startedBy: 'skip',
    was: 'plain',
    check: 'name',
    name: 'plain',
    effects: 'skip',
};

const roleOf = (field: string): FieldRole => FIELD_ROLES[field as keyof typeof FIELD_ROLES] ?? 'plain';

/** Fields that name the element an `option` belongs to. */
const ELEMENT_FIELDS = ['target', 'obstacle', 'complication', 'opportunity', 'activity'];

/** An option is named within its element, which is another field of the same record. */
function optionName(record: Record<string, unknown>, option: string, name: NameOf): string {
    const element = ELEMENT_FIELDS.map((field) => record[field]).find((value) => typeof value === 'string');
    return typeof element === 'string' ? name(optionKey(element, option)) : option;
}

function detailOf(field: string, value: unknown, name: NameOf): Detail | undefined {
    if (typeof value === 'string') return roleOf(field) === 'name' ? name(value) : value;
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    // An Edge Point written out in place, rather than named by id.
    if (typeof value === 'object' && value !== null && 'name' in value && typeof value.name === 'string') {
        return value.name;
    }
    return undefined;
}

/**
 * The fields of an event, a change or an effect, ready to be worded: ids replaced by names, and anything that cannot
 * be shown as one value left out. The `kind` says which line of the language file words them.
 */
export function detailsOf(record: { kind: string }, name: NameOf): Record<string, Detail> {
    return Object.fromEntries(
        Object.entries(record).flatMap(([field, value]): [string, Detail][] => {
            const role = roleOf(field);
            if (role === 'skip') return [];
            if (role === 'option' && typeof value === 'string') return [[field, optionName(record, value, name)]];
            const detail = detailOf(field, value, name);
            return detail === undefined ? [] : [[field, detail]];
        }),
    );
}

/** Something to word: its kind and its details. */
export interface Worded {
    kind: string;
    details: Record<string, Detail>;
}

export const worded = (record: { kind: string }, name: NameOf): Worded => ({
    kind: record.kind,
    details: detailsOf(record, name),
});
