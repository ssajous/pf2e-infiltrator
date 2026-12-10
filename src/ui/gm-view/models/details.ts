import { type NameOf, optionKey } from './names';

export type Detail = string | number | boolean;

/** Fields that hold the id of a design element, a PC or a held Edge Point, which the GM reads by name. */
const NAMED_FIELDS = new Set([
    'target',
    'obstacle',
    'objective',
    'reason',
    'flag',
    'band',
    'threshold',
    'startOption',
    'complication',
    'opportunity',
    'activity',
    'timer',
    'edgePoint',
    'pc',
]);

/** Fields every event carries, which say nothing about what it did. */
const STAMP_FIELDS = new Set(['id', 'seq', 'time', 'user', 'undone', 'kind']);

/** Fields that name the element an `option` belongs to. */
const ELEMENT_FIELDS = ['target', 'obstacle', 'complication', 'opportunity', 'activity'];

/** An option is named within its element, which is another field of the same record. */
function optionName(record: Record<string, unknown>, option: string, name: NameOf): string {
    const element = ELEMENT_FIELDS.map((field) => record[field]).find((value) => typeof value === 'string');
    return typeof element === 'string' ? name(optionKey(element, option)) : option;
}

function detailOf(field: string, value: unknown, name: NameOf): Detail | undefined {
    if (typeof value === 'string') return NAMED_FIELDS.has(field) ? name(value) : value;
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
            if (STAMP_FIELDS.has(field)) return [];
            if (field === 'option' && typeof value === 'string') return [[field, optionName(record, value, name)]];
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
