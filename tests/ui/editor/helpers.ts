import { type FieldPath, describeDesignFields } from '../../../src/rules/editing';
import { namedOwners } from '../../../src/ui/editor/models/navigation';
import type { FormContext } from '../../../src/ui/editor/models/form';
import type { EditorWords } from '../../../src/ui/editor/models/words';
import { language } from '../language-stub';
import { party } from '../gm-view/helpers';

import { example } from '../gm-view/helpers';

export { example };

function lookUp(key: string): string | undefined {
    const found = `PF2EInfiltrator.${key}`
        .split('.')
        .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], language);
    return typeof found === 'string' ? found : undefined;
}

/** The editor's words over the real language file. pf2e's own words are stood in for by the list and value. */
export const words: EditorWords = {
    text: (key) => lookUp(key) ?? key,
    format: (key, data) =>
        (lookUp(key) ?? key).replace(/{(\w+)}/g, (match, name: string) => (name in data ? String(data[name]) : match)),
    optional: lookUp,
    system: (list, value) => `pf2e ${list} ${value}`,
};

/** A form context for the example design and a party of four at level 5, with nothing refused or warned. */
export function contextOf(extra: Partial<FormContext> = {}): FormContext {
    return {
        design: example,
        words,
        errors: new Map(),
        attempts: new Map(),
        warned: new Set(),
        navigated: new Set(),
        named: namedOwners(describeDesignFields()),
        party,
        partyFound: true,
        domId: (path: FieldPath) => `editor-${path}`,
        ...extra,
    };
}
