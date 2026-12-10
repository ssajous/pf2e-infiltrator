import { format, wordedValue } from '../foundry/i18n';
import type { DesignWarning } from '../rules/checker';
import type { Design } from '../rules/schema/design';
import { elementLabelsOf } from './element-labels';

/** A value of a warning's data, as text for its message. */
function asText(key: string, value: unknown): string | number {
    const worded = wordedValue(key, value);
    if (worded !== undefined) return worded;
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

/**
 * A design's warnings in words, each element called as everywhere else (`elementLabelsOf`): by its name, or a
 * threshold by its band and starting AP, never by its id alone.
 */
export function namedWarningMessages(design: Design, warnings: DesignWarning[]): string[] {
    const labels = elementLabelsOf(design);
    const called = (value: unknown) => (typeof value === 'string' ? (labels.get(value) ?? value) : value);
    return warnings.map((warning) =>
        warningMessage({
            ...warning,
            elementId: String(called(warning.elementId)),
            // The same data, its element ids called by name: words only, so the shape is the warning's own.
            data: Object.fromEntries(Object.entries(warning.data).map(([key, value]) => [key, called(value)])),
        } as DesignWarning),
    );
}
