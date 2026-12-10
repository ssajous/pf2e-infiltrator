import { format, localize } from '../../foundry/i18n';
import { templatePath } from '../templates';
import type { ImpactModel } from './models/impact';

const renderTemplate = (name: string, data: object): Promise<string> =>
    foundry.applications.handlebars.renderTemplate(templatePath(name), data);

/** What a one-line text dialog asks for. */
export interface TextRequest {
    title: string;
    label: string;
    hint?: string;
    value?: string;
}

/**
 * Asks for one line of text, with the focus in it and Enter to accept. Undefined when the GM closes the dialog or
 * leaves the line empty.
 */
export async function askText({ title, label, hint, value = '' }: TextRequest): Promise<string | undefined> {
    const content = await renderTemplate('editor/dialogs/text.hbs', { label, hint, value });
    const form = await foundry.applications.api.DialogV2.input({
        window: { title },
        content,
        ok: { label: localize('Editor.Ui.Accept') },
        // What is there already is selected, so that typing replaces it (`client/applications/api/dialog.mjs:420`).
        render: (_event, dialog) => dialog.element.querySelector<HTMLInputElement>('input[name="value"]')?.select(),
    });
    const text = typeof form?.value === 'string' ? form.value.trim() : '';
    return text === '' ? undefined : text;
}

/** What a confirmation says: the question, and what runs of the design would lose. */
export interface ConfirmRequest {
    title: string;
    question?: string;
    impact?: ImpactModel;
}

/** Asks the GM to confirm a change that cannot be taken back. True only for yes. */
export async function confirmChange({ title, question, impact }: ConfirmRequest): Promise<boolean> {
    const content = await renderTemplate('editor/dialogs/confirm.hbs', { question, impact });
    return (await foundry.applications.api.DialogV2.confirm({ window: { title }, content })) === true;
}

/** The title of the dialog that names a new element of a list. */
export const newElementTitle = (list: string): string => format('Editor.Ui.Name.Title', { list });
