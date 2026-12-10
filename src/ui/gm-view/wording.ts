import { format, langKey, localize, wordedValue } from '../../foundry/i18n';
import type { Detail, Worded } from './models/details';

/** What is worded: a log event, what an event changed, or an effect a fired timer would apply. */
export type WordedSection = 'Event' | 'Change' | 'Effect';

/**
 * Fields a record may leave out. When the line for its kind has no place for one that is present, it is added after
 * the line, in this order, so that no line of the language file has a gap to fill.
 */
const OPTIONAL_FIELDS = ['startOption', 'degree', 'band', 'option', 'pc', 'holder'];

function wordedDetail(field: string, value: Detail): string | number {
    if (typeof value === 'boolean') return localize(value ? 'GmView.Log.On' : 'GmView.Log.Off');
    if (field === 'amount' && typeof value === 'number') return value > 0 ? `+${value}` : `${value}`;
    return wordedValue(field, value) ?? value;
}

/** Fields whose value can pick the line: the language then has one line per value under the kind. */
const VARIANT_FIELDS = ['to', 'was'];

/** The language key of a record's line: its kind's, or the line for its variant when the language has one. */
function lineKey(section: WordedSection, { kind, details }: Worded): string {
    const key = `GmView.${section}.${kind}`;
    const variant = VARIANT_FIELDS.map((field) => details[field]).find((value) => typeof value === 'string');
    if (typeof variant !== 'string') return key;
    const variantKey = `${key}.${variant}`;
    return game.i18n.localize(langKey(variantKey)) === langKey(variantKey) ? key : variantKey;
}

/** One line: the record's kind worded by the language file, filled in with its details. */
export function word(section: WordedSection, worded: Worded): string {
    const { details } = worded;
    const key = lineKey(section, worded);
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
 * An event and what it changed, as two strings, with nothing said twice. A change whose words the event's line already
 * holds (a manual mark, a dismissal, a grant) is left out; a change that says what the event says and more (a reveal
 * that names the PC it reached) stands in for the event's line.
 */
export function logLine(event: Worded, changes: Worded[]): { text: string; changesText: string } {
    const said = word('Event', event);
    const lines = changes.map((change) => word('Change', change));
    const fuller = lines.find((line) => line.length > said.length && line.startsWith(said));
    const text = fuller ?? said;
    const changesText = lines.filter((line) => line !== fuller && !text.startsWith(line)).join('; ');
    return { text, changesText };
}
