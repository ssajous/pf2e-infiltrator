import { MODULE_ID } from '../constants';

/** The JournalEntryPage sub-types this module declares in `module.json`, under `documentTypes`. */
export const PAGE_SUBTYPES = ['design', 'run', 'card'] as const;

export type PageSubtype = (typeof PAGE_SUBTYPES)[number];

/** Foundry names a module's sub-type `<moduleId>.<type>` at run time (`common/data/fields.mjs`, TypeDataField). */
export const PAGE_TYPES = Object.fromEntries(
    PAGE_SUBTYPES.map((subtype) => [subtype, `${MODULE_ID}.${subtype}`]),
) as Record<PageSubtype, string>;
