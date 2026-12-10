import { MODULE_ID } from '../../constants';
import { readDesignPage } from '../../foundry/design';
import { schemaErrorMessage } from '../../foundry/schema-messages';
import { openPreparation, opensInPreparation, startRun } from '../../foundry/start-run';
import { checkDesign } from '../../rules/checker';
import type { Design } from '../../rules/schema/design';
import { warningMessage } from '../design-messages';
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
    static override DEFAULT_OPTIONS: ApplicationOptions<DesignPageSheet> = {
        classes: [MODULE_ID],
        viewClasses: [`${MODULE_ID}-design`],
        // Only owners, in practice GMs, see a design: a journal shared by mistake still shows players nothing.
        viewPermission: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER,
        actions: { pf2eInfiltratorStartRun: DesignPageSheet.#startRun },
    };

    static override VIEW_PARTS = { content: { template: templatePath('sheets/design.hbs'), root: true } };

    override async _prepareContentContext(context: ApplicationRenderContext): Promise<void> {
        const reading = readDesignPage(this.page);
        context.title = this.page.parent?.name ?? this.page.name;
        if (!reading.ok) {
            context.invalid = true;
            context.errors = (reading.errors ?? []).map(schemaErrorMessage);
            return;
        }
        context.summary = summary(reading.design);
        context.warnings = checkDesign(reading.design).map(warningMessage);
        context.canStart = game.user.isGM;
    }

    static async #startRun(this: DesignPageSheet): Promise<void> {
        const reading = readDesignPage(this.page);
        if (!reading.ok) return;
        if (opensInPreparation(reading.design)) {
            const run = await openPreparation(reading.entry);
            if (run) openGmView(run);
            return;
        }
        const startOption = await chooseStartOption(reading.design);
        if (startOption === CANCELLED) return;
        const run = await startRun(reading.entry, startOption);
        if (run) openGmView(run);
    }
}
