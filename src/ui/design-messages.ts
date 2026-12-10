import { format } from '../foundry/i18n';
import type { DesignWarning } from '../rules/checker';
import type { SchemaError } from '../rules/schema/errors';

/** A value of a warning's data, as text for its message. */
function asText(value: unknown): string | number {
    if (typeof value === 'number' || typeof value === 'string') return value;
    if (Array.isArray(value)) return value.join(', ');
    return JSON.stringify(value);
}

/** A checker warning in words. The language file words each code, from the element id and the warning's data. */
export function warningMessage({ code, elementId, data }: DesignWarning): string {
    const words = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, asText(value)]));
    return format(`Design.Warning.${code}`, { element: elementId, ...words });
}

/** Where a design fails its schema: the path to the value and the validator's code for what is wrong. */
export function schemaErrorMessage({ path, code }: SchemaError): string {
    return format('Design.SchemaError', { path: path.map(String).join('.') || '/', code });
}
