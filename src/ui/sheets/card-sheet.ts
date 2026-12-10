import { MODULE_ID } from '../../constants';
import { CARD_KIND_VIEWS } from '../cards/card-kinds';
import { cardContext } from '../cards/card-context';
import { templatePath } from '../templates';

/** A player card in the run journal. It draws itself from the design and the run's state on every render. */
export class CardPageSheet extends foundry.applications.sheets.journal.JournalEntryPageHandlebarsSheet {
    static override DEFAULT_OPTIONS: ApplicationOptions = { classes: [MODULE_ID], viewClasses: [`${MODULE_ID}-card`] };

    // The layout is one template; each kind draws its body with its own partial (`CARD_KIND_VIEWS`).
    static override VIEW_PARTS = {
        content: {
            template: templatePath('cards/card.hbs'),
            templates: [
                ...Object.values(CARD_KIND_VIEWS).map(({ template }) => template),
                ...['strip', 'ways', 'heading', 'route'].map((name) => templatePath(`cards/${name}.hbs`)),
            ],
            root: true,
        },
    };

    override async _prepareContentContext(context: ApplicationRenderContext): Promise<void> {
        Object.assign(context, await cardContext(this.page));
    }
}
