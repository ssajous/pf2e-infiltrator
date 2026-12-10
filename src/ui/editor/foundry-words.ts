import { format, langKey, localize } from '../../foundry/i18n';
import type { EditorWords, SystemList } from './models/words';

/** pf2e's own label key for a value of one of its lists (`src/scripts/config/index.ts` in pf2e 8.7.0). */
const SYSTEM_LABELS: Record<SystemList, (value: string) => string | undefined> = {
    skill: (value) => CONFIG.PF2E.skills[value]?.label,
    save: (value) => CONFIG.PF2E.saves[value],
};

/** The editor's words, from the module's language file and from pf2e's. */
export const foundryWords: EditorWords = {
    text: localize,
    format,
    optional: (key) => (game.i18n.has(langKey(key)) ? localize(key) : undefined),
    system: (list, value) => {
        const key = SYSTEM_LABELS[list](value);
        return key ? game.i18n.localize(key) : value;
    },
};
