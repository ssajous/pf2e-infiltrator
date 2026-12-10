import { LANGUAGE_ROOT } from '../constants';

/** The full language-file key for a key under this module's root. */
export const langKey = (key: string): string => `${LANGUAGE_ROOT}.${key}`;

export const localize = (key: string): string => game.i18n.localize(langKey(key));

/** The words for a key the language file may leave out, such as a field's hint, or undefined when it does. */
export const localizeIfAny = (key: string): string | undefined =>
    game.i18n.has(langKey(key)) ? localize(key) : undefined;

export const format = (key: string, data: Record<string, string | number>): string =>
    game.i18n.format(langKey(key), data);

/**
 * Fields whose values are words from a fixed list, by the part of the language file that words them. Log lines, chat
 * cards and design warnings all word their data through this one table.
 */
const WORDED_VALUES: Record<string, string> = {
    degree: 'Degree',
    shown: 'Degree',
    fakeAs: 'Degree',
    pool: 'GmView.Pool',
    phase: 'GmView.Phase',
    kind: 'GmView.EdgePoints.Kind',
};

/** A field's value in words when it is one of a fixed list, else undefined. */
export const wordedValue = (field: string, value: unknown): string | undefined =>
    Object.hasOwn(WORDED_VALUES, field) && typeof value === 'string'
        ? localize(`${WORDED_VALUES[field]}.${value}`)
        : undefined;
