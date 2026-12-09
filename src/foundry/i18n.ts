import { LANGUAGE_ROOT } from '../constants';

/** The full language-file key for a key under this module's root. */
export const langKey = (key: string): string => `${LANGUAGE_ROOT}.${key}`;

export const localize = (key: string): string => game.i18n.localize(langKey(key));

export const format = (key: string, data: Record<string, string | number>): string =>
    game.i18n.format(langKey(key), data);
