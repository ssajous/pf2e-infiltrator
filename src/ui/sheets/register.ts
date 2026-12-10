import { MODULE_ID } from '../../constants';
import { langKey } from '../../foundry/i18n';
import { PAGE_SUBTYPES, PAGE_TYPES, type PageSubtype } from '../../foundry/page-types';
import { CardPageSheet } from './card-sheet';
import { DesignPageSheet } from './design-sheet';
import { RunPageSheet } from './run-sheet';

type PageSheet = typeof foundry.applications.sheets.journal.JournalEntryPageHandlebarsSheet;

/** Every module page type needs a sheet, or the journal falls back to a generic form for GMs. */
const PAGE_SHEETS: Record<PageSubtype, PageSheet> = {
    design: DesignPageSheet,
    run: RunPageSheet,
    card: CardPageSheet,
};

export function registerSheets(): void {
    for (const subtype of PAGE_SUBTYPES) {
        foundry.applications.apps.DocumentSheetConfig.registerSheet(
            foundry.documents.JournalEntryPage,
            MODULE_ID,
            PAGE_SHEETS[subtype],
            { types: [PAGE_TYPES[subtype]], makeDefault: true, label: langKey(`Sheet.${subtype}`) },
        );
    }
}
