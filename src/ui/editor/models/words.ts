import { SAVES, SKILLS } from '../../../rules/schema/checks';

/** The fixed lists whose values pf2e words itself, so the module keeps no words of its own for them. */
export const SYSTEM_LISTS = { skill: SKILLS, save: SAVES } as const;

export type SystemList = keyof typeof SYSTEM_LISTS;

/** The list pf2e words when a choice offers exactly its values, in any order. */
export function systemListOf(values: readonly string[]): SystemList | undefined {
    const offered = new Set(values);
    return (Object.keys(SYSTEM_LISTS) as SystemList[]).find((list) => {
        const known: readonly string[] = SYSTEM_LISTS[list];
        return known.length === offered.size && known.every((value) => offered.has(value));
    });
}

/**
 * What the editor's models put into words, so that they stay free of Foundry. Keys are below the module's root key,
 * as the field description gives them.
 */
export interface EditorWords {
    text(key: string): string;
    format(key: string, data: Record<string, string | number>): string;
    /** The words for a key the language file may leave out, such as a field's hint. */
    optional(key: string): string | undefined;
    /** pf2e's own words for a value of one of its lists. */
    system(list: SystemList, value: string): string;
}

/** The editor's own words, apart from those of the fields, which the description names. */
export const UI = 'Editor.Ui';
