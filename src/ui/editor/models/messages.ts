import type { EditError, FieldPath } from '../../../rules/editing';
import { type EditorWords, UI } from './words';

/**
 * The codes with which the editing rules refuse an edit of their own accord, before the parser sees it. A code that
 * the rules add later needs its line here and in the language file, which a test holds them to.
 */
export const REFUSAL_CODES = [
    'unknownPath',
    'notAnItem',
    'alreadyThere',
    'nothingToPointAt',
    'unknownKind',
    'notSwitchable',
    'idTaken',
    'nothingToRename',
    'stale',
] as const;

/** The parser's codes the editor words for an author. Any other is shown with its code. */
export const PARSER_CODES = ['invalid_type', 'too_small', 'too_big', 'invalid_format', 'invalid_value'] as const;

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
    if (isOneOf(REFUSAL_CODES, code)) return words.format(`${UI}.Refused.${code}`, filled);
    if (isOneOf(PARSER_CODES, code)) return words.format(`${UI}.Invalid.${code}`, filled);
    return words.format(`${UI}.Invalid.other`, { ...filled, code });
}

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
