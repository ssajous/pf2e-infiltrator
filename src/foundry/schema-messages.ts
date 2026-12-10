import type { SchemaError } from '../rules/schema/errors';
import { format } from './i18n';

/**
 * Where stored data fails its schema, in words from the language file. The path and the validator's code stay as
 * they are: they are what a JSON author needs to find the value.
 */
export function schemaErrorMessage({ path, code }: SchemaError): string {
    return format('Errors.SchemaError', { path: path.map(String).join('.') || '/', code });
}
