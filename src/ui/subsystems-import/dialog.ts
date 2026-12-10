import { MODULE_ID } from '../../constants';
import { localize, format } from '../../foundry/i18n';
import { importInfiltrations, notesBySection, readExport } from '../../foundry/subsystems-import';
import type { ConvertedInfiltration } from '../../rules/subsystems-import';
import { templatePath } from '../templates';
import { type ImportChoice, afterImport, freshChoice, reread, toImport, toggled } from './choice';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const BYTES_PER_MEGABYTE = 1024 * 1024;
/** The largest file the dialog reads. A PF2e Subsystems export holds text and image paths, far below this. */
const MAX_EXPORT_BYTES = 5 * BYTES_PER_MEGABYTE;

/**
 * Import from PF2e Subsystems: the GM pastes an export or picks its file, reads what the converter found (each
 * infiltration event and its notes, those that change play first), picks the events, and only then are journals
 * created. A file that is not an export shows why and creates nothing.
 */
export class SubsystemsImportDialog extends HandlebarsApplicationMixin(ApplicationV2) {
    static override DEFAULT_OPTIONS: ApplicationOptions<SubsystemsImportDialog> = {
        id: `${MODULE_ID}-subsystems-import`,
        classes: [MODULE_ID],
        window: { title: 'PF2EInfiltrator.Import.Title', icon: 'fa-solid fa-file-import', resizable: true },
        position: { width: 640, height: 'auto' },
        actions: { read: SubsystemsImportDialog.#read, import: SubsystemsImportDialog.#import },
    };

    override _onClose(options: object): void {
        super._onClose(options);
        openDialog = undefined;
    }

    static override PARTS = { body: { template: templatePath('import/dialog.hbs'), scrollable: [''] } };

    /** The export as pasted. A chosen file's text is read but not shown back. */
    #text = '';
    #errors: string[] = [];
    #found: ConvertedInfiltration[] = [];
    /** The events the GM picked, and those already imported. */
    #choice: ImportChoice = freshChoice([]);
    /** An import is under way: Import is disabled until it ends, so a double click imports nothing twice. */
    #importing = false;

    override async _prepareContext(): Promise<ApplicationRenderContext> {
        return {
            text: this.#text,
            errors: this.#errors,
            importing: this.#importing,
            events: this.#found.map(({ sourceId, name, design, notes }) => ({
                sourceId,
                name,
                chosen: this.#choice.chosen.has(sourceId),
                importedAs: this.#choice.imported.get(sourceId),
                sections: notesBySection({ design, notes }),
            })),
        };
    }

    override async _onRender(context: ApplicationRenderContext, options: ApplicationRenderOptions): Promise<void> {
        await super._onRender(context, options);
        this.element.querySelector<HTMLInputElement>('input[name=file]')?.addEventListener('change', (event) => {
            const file = (event.target as HTMLInputElement).files?.[0];
            if (file) void this.#readFile(file);
        });
        for (const box of this.element.querySelectorAll<HTMLInputElement>('input[data-source-id]')) {
            box.addEventListener('change', () => {
                this.#choice = toggled(this.#choice, box.dataset.sourceId ?? '', box.checked);
            });
        }
    }

    async #readFile(file: File): Promise<void> {
        // Nothing is read while an import runs: it would change the events the import is working through.
        if (this.#importing) return;
        if (file.size > MAX_EXPORT_BYTES) {
            const megabytes = String(MAX_EXPORT_BYTES / BYTES_PER_MEGABYTE);
            return this.#show({ errors: [format('Import.Error.fileTooLarge', { megabytes })] });
        }
        try {
            this.#convert(await file.text());
        } catch {
            this.#show({ errors: [localize('Import.Error.fileUnreadable')] });
        }
    }

    /** Reads the export and shows what it holds, or why it is not one. Creates nothing. */
    #convert(text: string): void {
        const reading = readExport(text, localize('Import.Error.notJson'));
        if (!reading.ok) return this.#show({ errors: reading.errors.map(({ message }) => message) });
        this.#show({ found: reading.infiltrations });
    }

    #show({ errors = [], found = [] }: { errors?: string[]; found?: ConvertedInfiltration[] }): void {
        this.#errors = errors;
        this.#found = found;
        this.#choice = reread(
            this.#choice,
            found.map(({ sourceId }) => sourceId),
        );
        void this.render();
    }

    static #read(this: SubsystemsImportDialog): void {
        if (this.#importing) return;
        this.#text = this.element.querySelector<HTMLTextAreaElement>('textarea[name=export]')?.value ?? '';
        this.#convert(this.#text);
    }

    static async #import(this: SubsystemsImportDialog): Promise<void> {
        if (this.#importing) return;
        const chosen = toImport(this.#found, this.#choice);
        if (chosen.length === 0) {
            ui.notifications.warn(localize('Import.NothingChosen'));
            return;
        }
        this.#importing = true;
        await this.render();
        try {
            await this.#importChosen(chosen);
        } finally {
            this.#importing = false;
            if (this.rendered) await this.render();
        }
    }

    async #importChosen(chosen: ConvertedInfiltration[]): Promise<void> {
        const imported = await importInfiltrations(chosen);
        this.#choice = afterImport(this.#choice, imported);
        const made = imported.flatMap((event) => (event.ok ? [event] : []));
        if (made.length > 0) {
            const names = made.map(({ name }) => name).join(', ');
            ui.notifications.info(format('Import.Imported', { names }));
        }
        this.#errors = imported.flatMap((event) =>
            event.ok ? [] : [format('Import.CreateFailed', { name: event.name, errors: event.errors.join('; ') })],
        );
        if (this.#errors.length > 0) return;
        await this.close();
        // The first design opens, as Starter Design opens its own.
        void game.journal.get(made[0]?.journalId ?? '')?.sheet.render({ force: true });
    }
}

/** The dialog is one window: a second click brings the open one forward, with what it has read. */
let openDialog: SubsystemsImportDialog | undefined;

export function openSubsystemsImport(): void {
    openDialog ??= new SubsystemsImportDialog();
    void openDialog.render({ force: true });
}
