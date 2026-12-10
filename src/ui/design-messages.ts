import { format, localize } from '../foundry/i18n';
import type { DesignWarning } from '../rules/checker';

/** Warning data whose values are degrees of success, worded from the language file. */
const DEGREE_FIELDS = new Set(['degree', 'fakeAs']);

/** A value of a warning's data, as text for its message. */
function asText(key: string, value: unknown): string | number {
    if (DEGREE_FIELDS.has(key) && typeof value === 'string') return localize(`Degree.${value}`);
    if (typeof value === 'number' || typeof value === 'string') return value;
    if (Array.isArray(value)) return value.join(', ');
    return JSON.stringify(value);
}

/**
 * A checker warning in words. The language file words each code from `at`, the element to look at, and the
 * warning's own data, which can name another element (`element`) as well.
 */
export function warningMessage({ code, elementId, data }: DesignWarning): string {
    const words = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, asText(key, value)]));
    return format(`Design.Warning.${code}`, { ...words, at: elementId });
}
