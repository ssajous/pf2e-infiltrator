import { MODULE_ID } from '../../constants';
import { readDesignPage } from '../../foundry/design';
import { type PartyReading, readParty } from '../../foundry/party';
import { type FeasibilityInputs, defaultInputs } from '../../foundry/feasibility-inputs';
import { mountFeasibilityPanel } from '../feasibility/panel';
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

/** The feasibility panel's choices for each design page, kept while the world is open, so a re-render keeps them. */
const panelInputs = new Map<string, FeasibilityInputs>();

function inputsOf(pageUuid: string, party: PartyReading): FeasibilityInputs {
    const kept = panelInputs.get(pageUuid) ?? defaultInputs(party.found ? party.party : undefined);
    panelInputs.set(pageUuid, kept);
    return kept;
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

    override async _onRender(context: ApplicationRenderContext, options: ApplicationRenderOptions): Promise<void> {
        await super._onRender(context, options);
        const root = this.element.querySelector<HTMLElement>('.pf2e-infiltrator-feasibility-mount');
        const reading = readDesignPage(this.page);
        if (!root || !reading.ok) return;
        const party = readParty(game.actors.party);
        await mountFeasibilityPanel(
            root,
            { design: reading.design, partyFound: party.found },
            inputsOf(this.page.uuid, party),
        );
    }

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
