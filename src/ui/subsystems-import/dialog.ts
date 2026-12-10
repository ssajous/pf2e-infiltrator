import { MODULE_ID } from '../../constants';
import { localize, format } from '../../foundry/i18n';
import { conversionErrorMessages, importInfiltrations, noteText } from '../../foundry/subsystems-import';
import { type ConvertedInfiltration, convertSubsystemsExport } from '../../rules/subsystems-import';
import { templatePath } from '../templates';
import { noteGroups, parsedExport } from '../../foundry/subsystems-notes';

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
    /** The events the GM picked, by source id. All are picked when read. */
    readonly #chosen = new Set<string>();

    override async _prepareContext(): Promise<ApplicationRenderContext> {
        return {
            text: this.#text,
            errors: this.#errors,
            events: this.#found.map(({ sourceId, name, design, notes }) => ({
                sourceId,
                name,
                chosen: this.#chosen.has(sourceId),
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
                const id = box.dataset.sourceId ?? '';
                if (box.checked) this.#chosen.add(id);
                else this.#chosen.delete(id);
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
        this.#chosen.clear();
        for (const { sourceId } of found) this.#chosen.add(sourceId);
        void this.render();
    }

    static #read(this: SubsystemsImportDialog): void {
        this.#text = this.element.querySelector<HTMLTextAreaElement>('textarea[name=export]')?.value ?? '';
        this.#convert();
    }

    static async #import(this: SubsystemsImportDialog): Promise<void> {
        const chosen = this.#found.filter(({ sourceId }) => this.#chosen.has(sourceId));
        if (chosen.length === 0) {
            ui.notifications.warn(localize('Import.NothingChosen'));
            return;
        }
        const imported = await importInfiltrations(chosen);
        const failed = imported.flatMap((event) =>
            event.ok ? [] : [format('Import.CreateFailed', { name: event.name, errors: event.errors.join('; ') })],
        );
        const made = imported.flatMap((event) => (event.ok ? [event.journalId] : []));
        if (made.length > 0) ui.notifications.info(format('Import.Imported', { count: made.length }));
        if (failed.length > 0) return this.#show({ errors: failed, found: this.#found });
        await this.close();
        // The first design opens, as Starter Design opens its own.
        void game.journal.get(made[0])?.sheet.render({ force: true });
    }
}

export const openSubsystemsImport = (): void => void new SubsystemsImportDialog().render({ force: true });
