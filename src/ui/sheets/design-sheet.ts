import { MODULE_ID } from '../../constants';
import { readDesignPage } from '../../foundry/design';
import { foundParty, readParty } from '../../foundry/party';
import { type FeasibilityInputs, defaultInputs } from '../../foundry/feasibility-inputs';
import { mountFeasibilityPanel } from '../feasibility/panel';
import { schemaErrorMessage } from '../../foundry/schema-messages';
import { openPreparation, startRun } from '../../foundry/start-run';
import { opensInPreparation } from '../../rules/phases';
import { checkDesign } from '../../rules/checker';
import { outlineOf } from '../../rules/editing';
import { namedWarningMessages } from '../design-messages';
import { EDITOR_ACTIONS, keepPresses } from '../editor/actions';
import { listenToRichText, markTyping, takeChange } from '../editor/changes';
import { DesignEditor } from '../editor/design-editor';
import { foundryWords } from '../editor/foundry-words';
import { designView } from '../editor/models/design-view';
import { designSummary } from '../editor/models/summary';
import { localize } from '../../foundry/i18n';
import { EDITOR_PARTS, EDITOR_POSITION } from '../editor/parts';
import { openGmView } from '../gm-view/gm-view';
import { CANCELLED, chooseStartOption } from '../start-option-dialog';
import { templatePath } from '../templates';

const { JournalEntryPageHandlebarsSheet } = foundry.applications.sheets.journal;

/**
 * The design page, which only the GM sees. View mode shows what the design holds, what the checker found, Start run
 * and the feasibility panel; edit mode is the editor (spec section 19), with core's page header and without its Save
 * button, since every change is written as it is made.
 */
export class DesignPageSheet extends JournalEntryPageHandlebarsSheet {
    static override DEFAULT_OPTIONS: ApplicationOptions<DesignPageSheet> = {
        classes: [MODULE_ID, 'design-editor'],
        viewClasses: [`${MODULE_ID}-design`],
        // Only owners see the page, and only a GM reads the design on it (`designView`).
        viewPermission: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER,
        position: EDITOR_POSITION,
        actions: { pf2eInfiltratorStartRun: DesignPageSheet.#startRun, ...EDITOR_ACTIONS },
    };

    static override VIEW_PARTS = { content: { template: templatePath('sheets/design.hbs'), root: true } };

    static override EDIT_PARTS = { header: JournalEntryPageHandlebarsSheet.EDIT_PARTS.header, ...EDITOR_PARTS };

    readonly editor = new DesignEditor(this);

    /**
     * The feasibility panel's inputs the GM changed in this window, kept across its re-renders. The rest follow the
     * party, as the GM view's do: the view of the page in its journal and the editor each keep their own.
     */
    readonly #feasibilityTouched: Partial<FeasibilityInputs> = {};

    /**
     * Only a GM edits a design. A player who owns the journal gets no edit button in it (the journal reads
     * `isEditable`, `journal-entry-sheet.mjs:533`), and edit mode refuses to open for them.
     */
    override get isEditable(): boolean {
        return super.isEditable && game.user.isGM;
    }

    override _canRender(options: ApplicationRenderOptions): void {
        super._canRender(options);
        // A thrown error is shown as a warning and the sheet is not drawn (`application.mjs:521-527`).
        if (!this.isView && !game.user.isGM) throw new Error(localize('Errors.GmOnly'));
    }

    override async _onFirstRender(context: ApplicationRenderContext, options: ApplicationRenderOptions): Promise<void> {
        await super._onFirstRender(context, options);
        if (this.isView) return;
        markTyping(this.element, this.editor);
        keepPresses(this);
    }

    override _preSyncPartState(
        partId: string,
        newElement: HTMLElement,
        priorElement: HTMLElement,
        state: Record<string, unknown>,
    ): void {
        super._preSyncPartState(partId, newElement, priorElement, state);
        if (!this.isView) this.editor.captureControls(partId, priorElement, state);
    }

    override _syncPartState(
        partId: string,
        newElement: HTMLElement,
        priorElement: HTMLElement,
        state: Record<string, unknown>,
    ): void {
        super._syncPartState(partId, newElement, priorElement, state);
        if (!this.isView) this.editor.restoreControls(partId, newElement, state);
    }

    override async _prepareContext(options: ApplicationRenderOptions): Promise<ApplicationRenderContext> {
        const context = await super._prepareContext(options);
        if (!this.isView) context.editor = await this.editor.model();
        return context;
    }

    override _onChangeForm(formConfig: object, event: Event): void {
        if (!this.isView && takeChange(this.editor, event)) return;
        super._onChangeForm(formConfig, event);
    }

    override async _onRender(context: ApplicationRenderContext, options: ApplicationRenderOptions): Promise<void> {
        await super._onRender(context, options);
        if (!this.isView) {
            listenToRichText(this.element, this.editor);
            this.editor.afterDraw();
        }
        // View mode draws the panel below Start run; edit mode, beside the design check (spec section 19). Every
        // change to the design draws the sheet again, and so the estimate.
        const root = this.element.querySelector<HTMLElement>('.pf2e-infiltrator-feasibility-mount');
        const reading = readDesignPage(this.page);
        if (!root || !reading.ok || !game.user.isGM) return;
        const party = readParty(game.actors.party);
        const inputs = { ...defaultInputs(foundParty(party)), ...this.#feasibilityTouched };
        await mountFeasibilityPanel(root, { design: reading.design, partyFound: party.found }, inputs, (key, value) =>
            Object.assign(this.#feasibilityTouched, { [key]: value }),
        );
    }

    override async _prepareContentContext(context: ApplicationRenderContext): Promise<void> {
        context.title = this.page.parent?.name ?? this.page.name;
        Object.assign(
            context,
            designView(game.user.isGM, () => this.#viewContent()),
        );
    }

    /** What view mode shows of the design, for a GM: what it holds and what the design check finds. */
    #viewContent() {
        const reading = readDesignPage(this.page);
        if (!reading.ok) return { invalid: true, errors: (reading.errors ?? []).map(schemaErrorMessage) };
        return {
            summary: designSummary(outlineOf(reading.design), foundryWords),
            warnings: namedWarningMessages(reading.design, checkDesign(reading.design)),
        };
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
