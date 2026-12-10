import { format, localize } from '../../foundry/i18n';
import type { EventDetail, LogRow } from './model';

/** Event fields whose values are words from a fixed list, each worded in the language file. */
const WORDED_FIELDS: Record<string, string> = {
    degree: 'Degree',
    pool: 'GmView.Pool',
    phase: 'GmView.Phase',
};

/**
 * Fields an event may leave out. Each is added after the event's own line, in this order, when present, so that no
 * line of the language file has a gap to fill.
 */
const OPTIONAL_FIELDS = ['startOption', 'band', 'option', 'pc'];

function wordedDetail(field: string, value: EventDetail): string | number {
    if (typeof value === 'boolean') return localize(value ? 'GmView.Log.On' : 'GmView.Log.Off');
    if (field === 'amount' && typeof value === 'number') return value > 0 ? `+${value}` : `${value}`;
    if (field in WORDED_FIELDS) return localize(`${WORDED_FIELDS[field]}.${value}`);
    return value;
}

/** One line of the log: the event's kind worded in the language file, filled in with its details. */
export function describeEvent({ kind, details }: LogRow): string {
    const words = Object.fromEntries(
        Object.entries(details).map(([field, value]) => [field, wordedDetail(field, value)]),
    );
    const extras = OPTIONAL_FIELDS.filter((field) => field in words).map((field) =>
        format(`GmView.Log.With.${field}`, { [field]: words[field] }),
    );
    return [format(`GmView.Log.Event.${kind}`, words), ...extras].join(' ');
}
