import { MODULE_ID } from '../../constants';
import { readDesignPage } from '../../foundry/design';
import { schemaErrorMessage } from '../../foundry/schema-messages';
import { openPreparation, startRun } from '../../foundry/start-run';
import { checkDesign } from '../../rules/checker';
import type { Design } from '../../rules/schema/design';
import { warningMessage } from '../design-messages';
import { EDITOR_ACTIONS } from '../editor/actions';
import { listenToRichText, markTyping, takeChange } from '../editor/changes';
import { DesignEditor } from '../editor/design-editor';
import { localize } from '../../foundry/i18n';
import { EDITOR_PARTS, EDITOR_POSITION } from '../editor/parts';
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

const { JournalEntryPageHandlebarsSheet } = foundry.applications.sheets.journal;

/**
 * The design page, which only the GM sees. View mode shows what the design holds, what the checker found, and Start
 * run; edit mode is the editor (spec section 19), with core's page header and without its Save button, since every
 * change is written as it is made.
 */
export class DesignPageSheet extends JournalEntryPageHandlebarsSheet {
    static override DEFAULT_OPTIONS: ApplicationOptions<DesignPageSheet> = {
        classes: [MODULE_ID, 'design-editor'],
        viewClasses: [`${MODULE_ID}-design`],
        // Only owners, in practice GMs, see a design: a journal shared by mistake still shows players nothing.
        viewPermission: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER,
        position: EDITOR_POSITION,
        actions: { pf2eInfiltratorStartRun: DesignPageSheet.#startRun, ...EDITOR_ACTIONS },
    };

    static override VIEW_PARTS = { content: { template: templatePath('sheets/design.hbs'), root: true } };

    static override EDIT_PARTS = { header: JournalEntryPageHandlebarsSheet.EDIT_PARTS.header, ...EDITOR_PARTS };

    readonly editor = new DesignEditor(this);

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
        if (!this.isView) markTyping(this.element);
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
        if (!this.isView) listenToRichText(this.element, this.editor);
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
        if (reading.design.preparation.activities.length > 0) {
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
