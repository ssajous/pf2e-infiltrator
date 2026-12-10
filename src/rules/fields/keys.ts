import type { Field, FieldDescription } from './description';

/** The language keys of a description, below the module's own root key. */
export interface FieldKeys {
    /** Keys the language file must have: every label, and the words for every choice, kind and alternative. */
    required: string[];
    /** Keys it may have: a hint for any field. A form shows a hint only when its key is there. */
    optional: string[];
}

function inside(field: Field): Field[] {
    switch (field.control) {
        case 'list':
            return [field.item];
        case 'group':
            return Object.values(field.fields);
        case 'kindSwitch':
            return [...Object.values(field.shared), ...field.kinds.flatMap(({ fields }) => Object.values(fields))];
        case 'byKey':
            return [field.value];
        case 'oneOf':
            return field.alternatives.map((alternative) => alternative.field);
        default:
            return [];
    }
}

function wordsOf(field: Field): string[] {
    switch (field.control) {
        case 'choice':
            return field.choices.map(({ label }) => label);
        case 'kindSwitch':
            return field.kinds.map(({ label }) => label);
        case 'byKey':
            return field.keys.map(({ label }) => label);
        case 'oneOf':
            return field.alternatives.map(({ label }) => label);
        default:
            return [];
    }
}

const withAllInside = (field: Field): Field[] => [field, ...inside(field).flatMap(withAllInside)];

const unique = (keys: string[]): string[] => [...new Set(keys)];

/**
 * Every language key a description uses, so that a test can hold the language file to them. Fields that share
 * their labels give the same key, which is listed once.
 */
export function fieldKeys({ root, definitions }: FieldDescription): FieldKeys {
    const fields = [root, ...Object.values(definitions)].flatMap(withAllInside);
    return {
        required: unique(fields.flatMap((field) => [field.label, ...wordsOf(field)])),
        optional: unique(fields.map(({ hint }) => hint)),
    };
}
