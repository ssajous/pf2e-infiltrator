import { MODULE_ID } from '../../constants';
import { readDesignOf } from '../../foundry/design';
import { startRun } from '../../foundry/start-run';
import { checkDesign } from '../../rules/checker';
import type { Design } from '../../rules/schema/design';
import { schemaErrorMessage, warningMessage } from '../design-messages';
import { openGmView } from '../gm-view/gm-view';
import { CANCELLED, chooseStartOption } from '../start-option-dialog';
import { templatePath } from '../templates';

/** How much of each kind of element the design has. */
function summary(design: Design) {
    return {
        objectives: design.objectives.length,
        obstacles: design.obstacles.length,
        complications: design.complications.length,
        opportunities: design.opportunities.length,
        startOptions: design.startOptions.length,
        activities: design.preparation.activities.length,
    };
}

/** The design page, which only the GM sees: what the design holds, what the checker found, and Start run. */
export class DesignPageSheet extends foundry.applications.sheets.journal.JournalEntryPageHandlebarsSheet {
    static override DEFAULT_OPTIONS: ApplicationOptions = {
        classes: [MODULE_ID],
        viewClasses: [`${MODULE_ID}-design`],
        actions: { pf2eInfiltratorStartRun: DesignPageSheet.#startRun },
    };

    static override VIEW_PARTS = { content: { template: templatePath('sheets/design.hbs'), root: true } };

    override async _prepareContentContext(context: ApplicationRenderContext): Promise<void> {
        const entry = this.page.parent;
        const reading = entry ? readDesignOf(entry) : undefined;
        if (!reading?.ok) {
            context.errors = (reading?.errors ?? []).map(schemaErrorMessage);
            return;
        }
        context.summary = summary(reading.design);
        context.warnings = checkDesign(reading.design).map(warningMessage);
        context.canStart = game.user.isGM;
    }

    static async #startRun(this: DesignPageSheet): Promise<void> {
        const entry = this.page.parent;
        const reading = entry ? readDesignOf(entry) : undefined;
        if (!entry || !reading?.ok) return;
        const startOption = await chooseStartOption(reading.design);
        if (startOption === CANCELLED) return;
        const run = await startRun(entry, startOption);
        if (run) openGmView(run);
    }
}
