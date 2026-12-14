import { MODULE_ID } from '../../constants';
import { type ImportedDesignFile, importDesignFile } from '../../foundry/design';
import { format, localize } from '../../foundry/i18n';
import { readDesignFile } from '../../foundry/journal-export';
import { PAGE_TYPES } from '../../foundry/page-types';
import { templatePath } from '../templates';
import { folderOptions } from './folders';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const BYTES_PER_MEGABYTE = 1024 * 1024;
/** The largest file the dialog reads. A design file holds text and image paths, far below this. */
const MAX_FILE_BYTES = 5 * BYTES_PER_MEGABYTE;
/** The folder select's value for the top level of the Journal sidebar. */
const NO_FOLDER = '';

/**
 * Import Infiltration: the GM pastes a design file or picks it, chooses the Journal folder, and gets one new design
 * journal. Text that is not a design file shows why and creates nothing.
 */
class DesignImportDialog extends HandlebarsApplicationMixin(ApplicationV2) {
    static override DEFAULT_OPTIONS: ApplicationOptions<DesignImportDialog> = {
        id: `${MODULE_ID}-design-import`,
        classes: [MODULE_ID],
        window: { title: 'PF2EInfiltrator.Import.Title', icon: 'fa-solid fa-file-import', resizable: true },
        position: { width: 560, height: 'auto' },
        actions: { import: DesignImportDialog.#import },
    };

    override _onClose(options: object): void {
        super._onClose(options);
        openDialog = undefined;
    }

    static override PARTS = { body: { template: templatePath('import/dialog.hbs'), scrollable: [''] } };

    #text = '';
    #folder = NO_FOLDER;
    #errors: string[] = [];
    /** An import is under way: Import is disabled until it ends, so a double click imports nothing twice. */
    #importing = false;

    override async _prepareContext(): Promise<ApplicationRenderContext> {
        return {
            text: this.#text,
            errors: this.#errors,
            importing: this.#importing,
            folders: folderOptions(game.journal.tree).map((folder) => ({
                ...folder,
                chosen: folder.id === this.#folder,
            })),
        };
    }

    override async _onRender(context: ApplicationRenderContext, options: ApplicationRenderOptions): Promise<void> {
        await super._onRender(context, options);
        this.element.querySelector<HTMLInputElement>('input[name=file]')?.addEventListener('change', (event) => {
            const file = (event.target as HTMLInputElement).files?.[0];
            if (file) void this.#readFile(file);
        });
    }

    /** What the GM has typed and chosen, kept so that a render (an error, the import's start) does not lose it. */
    #keepFields(): void {
        this.#text = this.element.querySelector<HTMLTextAreaElement>('textarea[name=design]')?.value ?? '';
        this.#folder = this.element.querySelector<HTMLSelectElement>('select[name=folder]')?.value ?? NO_FOLDER;
    }

    /** A chosen file fills the text box, where the GM can read it before importing. */
    async #readFile(file: File): Promise<void> {
        // Nothing is read while an import runs: it would change the text the import is working from.
        if (this.#importing) return;
        this.#keepFields();
        if (file.size > MAX_FILE_BYTES) {
            const megabytes = String(MAX_FILE_BYTES / BYTES_PER_MEGABYTE);
            return this.#show([format('Import.Error.fileTooLarge', { megabytes })]);
        }
        try {
            this.#text = await file.text();
            this.#show([]);
        } catch {
            this.#show([localize('Import.Error.fileUnreadable')]);
        }
    }

    /** Opens the dialog, or brings the open one forward with what the GM has typed and the folders as they are now. */
    open(): void {
        if (this.rendered) this.#keepFields();
        void this.render({ force: true });
    }

    #show(errors: string[]): void {
        this.#errors = errors;
        void this.render();
    }

    static async #import(this: DesignImportDialog): Promise<void> {
        if (this.#importing) return;
        this.#keepFields();
        const reading = readDesignFile(this.#text, {
            journal: localize('Api.NewDesignName'),
            page: localize('Api.DesignPageName'),
            designPageType: PAGE_TYPES.design,
        });
        if (!reading.ok) return this.#show([localize(`Import.Error.${reading.problem}`)]);
        if (this.#folder !== NO_FOLDER && !folderOptions(game.journal.tree).some(({ id }) => id === this.#folder)) {
            // Foundry would drop the unknown folder without a word and leave the journal at the top level.
            this.#folder = NO_FOLDER;
            return this.#show([localize('Import.Error.folderGone')]);
        }
        this.#importing = true;
        this.#errors = [];
        await this.render();
        const imported = await importDesignFile(reading.journal, this.#folder || undefined).catch(thrown);
        this.#importing = false;
        if (!imported.ok) return this.#show([failureMessage(imported)]);
        await this.close();
        void imported.entry.sheet.render({ force: true });
    }
}

type Thrown = { ok: false; problem: 'thrown'; message: string };

/** What Foundry threw while creating or importing, such as for a folder deleted while the dialog was open. */
const thrown = (error: unknown): Thrown => ({
    ok: false,
    problem: 'thrown',
    message: error instanceof Error ? error.message : String(error),
});

/** Why the journal is not there, worded for what happened. */
function failureMessage(failure: Exclude<ImportedDesignFile, { ok: true }> | Thrown): string {
    if (failure.problem === 'thrown') return format('Import.Failure.thrown', { message: failure.message });
    return localize(`Import.Failure.${failure.problem}`);
}

/** The dialog is one window: a second click brings the open one forward, with what it holds. */
let openDialog: DesignImportDialog | undefined;

export function openDesignImport(): void {
    openDialog ??= new DesignImportDialog();
    openDialog.open();
}
