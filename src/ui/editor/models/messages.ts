import { type EditError, type FieldPath, REFUSAL_CODES } from '../../../rules/editing';
import { type EditorWords, UI } from './words';

/**
 * What is wrong with a value, worded for an author: the parser's codes the editor knows, and `badNumber`, which a
 * number field reports for what it cannot read as a number. Any other parser code is shown as it is.
 */
export const INVALID_CODES = [
    'invalid_type',
    'too_small',
    'too_big',
    'invalid_format',
    'invalid_value',
    'badNumber',
] as const;

/**
 * The editor's own wordings of a refusal: `staleUntyped` is `stale` for an edit that left nothing typed in a field
 * to check again, such as a click on a button.
 */
const EDITOR_REFUSALS = ['staleUntyped'] as const;

const isOneOf = <Code extends string>(codes: readonly Code[], code: string): code is Code =>
    (codes as readonly string[]).includes(code);

/** A value of an error's data, as text for its message. */
function asText(value: unknown): string | number {
    if (typeof value === 'number' || typeof value === 'string') return value;
    if (Array.isArray(value)) return value.map(String).join(', ');
    return JSON.stringify(value) ?? '';
}

/** Why an edit was refused, in words. */
export function errorMessage({ code, data }: Pick<EditError, 'code' | 'data'>, words: EditorWords): string {
    const filled = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, asText(value)]));
    if (isOneOf(REFUSAL_CODES, code) || isOneOf(EDITOR_REFUSALS, code))
        return words.format(`${UI}.Refused.${code}`, filled);
    if (isOneOf(INVALID_CODES, code)) return words.format(`${UI}.Invalid.${code}`, filled);
    return words.format(`${UI}.Invalid.other`, { ...filled, code });
}

/** The reasons for refusing an edit that left nothing typed in a field, worded for that. */
export const withoutTyping = (errors: EditError[]): EditError[] =>
    errors.map((error) => (error.code === 'stale' ? { ...error, code: 'staleUntyped' } : error));

/**
 * The reasons for a refused edit, by the field each is shown at: the field the error names when the form has it,
 * else the field that was edited.
 */
export function errorsByField(
    errors: EditError[],
    edited: FieldPath,
    shown: (field: FieldPath) => boolean,
    words: EditorWords,
): Map<FieldPath, string[]> {
    const byField = new Map<FieldPath, string[]>();
    for (const error of errors) {
        const at = shown(error.field) ? error.field : edited;
        byField.set(at, [...(byField.get(at) ?? []), errorMessage(error, words)]);
    }
    return byField;
}

/**
 * The reasons shown after a refusal of an edit that left nothing typed, such as a click that waited for a commit
 * refused just before it: added to what is shown already, so that commit's reason, and its typed text, stay.
 */
export function withReasons(
    shown: ReadonlyMap<FieldPath, string[]>,
    added: ReadonlyMap<FieldPath, string[]>,
): Map<FieldPath, string[]> {
    const merged = new Map(shown);
    for (const [field, reasons] of added) merged.set(field, [...(merged.get(field) ?? []), ...reasons]);
    return merged;
}
