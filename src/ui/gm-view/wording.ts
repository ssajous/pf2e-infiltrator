import { format, langKey, localize } from '../../foundry/i18n';
import type { Detail, Worded } from './models/details';

/** What is worded: a log event, what an event changed, or an effect a fired timer would apply. */
export type WordedSection = 'Event' | 'Change' | 'Effect';

/** Fields whose values are words from a fixed list, each worded in the language file. */
const WORDED_FIELDS: Record<string, string> = {
    degree: 'Degree',
    pool: 'GmView.Pool',
    phase: 'GmView.Phase',
    to: 'GmView.Reveal',
};

/**
 * Fields a record may leave out. When the line for its kind has no place for one that is present, it is added after
 * the line, in this order, so that no line of the language file has a gap to fill.
 */
const OPTIONAL_FIELDS = ['startOption', 'degree', 'band', 'option', 'pc', 'holder'];

function wordedDetail(field: string, value: Detail): string | number {
    if (typeof value === 'boolean') return localize(value ? 'GmView.Log.On' : 'GmView.Log.Off');
    if (field === 'amount' && typeof value === 'number') return value > 0 ? `+${value}` : `${value}`;
    if (field in WORDED_FIELDS) return localize(`${WORDED_FIELDS[field]}.${value}`);
    return value;
}

/** One line: the record's kind worded by the language file, filled in with its details. */
export function word(section: WordedSection, { kind, details }: Worded): string {
    const key = `GmView.${section}.${kind}`;
    const words = Object.fromEntries(
        Object.entries(details).map(([field, value]) => [field, wordedDetail(field, value)]),
    );
    const line = game.i18n.localize(langKey(key));
    const extras = OPTIONAL_FIELDS.filter((field) => field in words && !line.includes(`{${field}}`)).map((field) =>
        format(`GmView.With.${field}`, { [field]: words[field] }),
    );
    return [format(key, words), ...extras].join(' ');
}

/** Several records of one section, as one line. */
export const wordAll = (section: WordedSection, items: Worded[]): string =>
    items.map((item) => word(section, item)).join('; ');

/**
 * An event and what it changed, as two strings. A change worded exactly as its event (a manual mark, a dismissal)
 * says nothing new and is left out.
 */
export function logLine(event: Worded, changes: Worded[]): { text: string; changesText: string } {
    const text = word('Event', event);
    const changesText = changes
        .map((change) => word('Change', change))
        .filter((line) => line !== text)
        .join('; ');
    return { text, changesText };
}
