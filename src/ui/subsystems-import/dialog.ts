import { MODULE_ID } from '../../constants';
import { localize, format } from '../../foundry/i18n';
import { conversionErrorMessages, importInfiltrations, noteText } from '../../foundry/subsystems-import';
import { type ConvertedInfiltration, convertSubsystemsExport } from '../../rules/subsystems-import';
import { templatePath } from '../templates';
import { noteGroups, parsedExport } from '../../foundry/subsystems-notes';
import { type ImportChoice, afterImport, freshChoice, toImport, toggled } from './choice';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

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

    static override PARTS = { body: { template: templatePath('import/dialog.hbs'), scrollable: [''] } };

    /** The export as pasted or read from the file. */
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
                groups: noteGroups(design, notes).map(({ code, changesPlay, lines }) => ({
                    title: localize(`Import.NoteTitle.${code}`),
                    changesPlay,
                    lines: lines.map(noteText),
                })),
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
        try {
            this.#text = await file.text();
        } catch {
            this.#show({ errors: [localize('Import.Error.fileUnreadable')] });
            return;
        }
        this.#convert();
    }

    /** Reads the export and shows what it holds, or why it is not one. Creates nothing. */
    #convert(): void {
        const parsed = parsedExport(this.#text);
        if (!parsed.ok) return this.#show({ errors: [localize('Import.Error.notJson')] });
        const conversion = convertSubsystemsExport(parsed.raw);
        if (!conversion.ok) return this.#show({ errors: conversionErrorMessages(conversion.errors) });
        this.#show({ found: conversion.infiltrations });
    }

    #show({ errors = [], found = [] }: { errors?: string[]; found?: ConvertedInfiltration[] }): void {
        this.#errors = errors;
        this.#found = found;
        this.#choice = freshChoice(found.map(({ sourceId }) => sourceId));
        void this.render();
    }

    static #read(this: SubsystemsImportDialog): void {
        this.#text = this.element.querySelector<HTMLTextAreaElement>('textarea[name=export]')?.value ?? '';
        this.#convert();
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

export const openSubsystemsImport = (): void => void new SubsystemsImportDialog().render({ force: true });
