import { MODULE_ID } from '../../constants';
import { openGmView } from '../gm-view/gm-view';
import { templatePath } from '../templates';

/** The run page, which only the GM sees: a way into the GM view. */
export class RunPageSheet extends foundry.applications.sheets.journal.JournalEntryPageHandlebarsSheet {
    static override DEFAULT_OPTIONS: ApplicationOptions = {
        classes: [MODULE_ID],
        viewClasses: [`${MODULE_ID}-run`],
        actions: { pf2eInfiltratorOpenGmView: RunPageSheet.#openGmView },
    };

    static override VIEW_PARTS = { content: { template: templatePath('sheets/run.hbs'), root: true } };

    static #openGmView(this: RunPageSheet): void {
        const entry = this.page.parent;
        if (entry) openGmView(entry);
    }
}
