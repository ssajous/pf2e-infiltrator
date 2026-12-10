import { infiltratorApi } from '../../api/api';
import { localize } from '../../foundry/i18n';
import { PAGE_TYPES } from '../../foundry/page-types';
import { blankDesign } from '../../rules/editing';
import { askText } from './dialogs';

/**
 * Asks for a name, creates a design journal holding the rules' blank design through the one path that creates
 * design journals (the API's, which imports it with Foundry's own `importFromJSON`), and opens its design in edit
 * mode: a page's own sheet is its edit mode (`journal-entry-page-sheet.mjs`, `mode: "edit"`).
 */
export async function newDesign(): Promise<void> {
    const name = await askText({
        title: localize('Editor.Ui.NewDesign'),
        label: localize('Editor.Ui.Name.Label'),
        value: localize('Api.NewDesignName'),
    });
    if (name === undefined) return;
    try {
        const { journalId } = await infiltratorApi().createDesignJournal(blankDesign(), { name });
        const page = game.journal.get(journalId)?.pages.find(({ type }) => type === PAGE_TYPES.design);
        if (page) await page.sheet.render({ force: true });
    } catch (error) {
        console.error(error);
        ui.notifications.error(error instanceof Error ? error.message : localize('Editor.Ui.NotCreated'));
    }
}
