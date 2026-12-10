import { type Edit, type EditResult, applyEdit, blankDesign } from '../rules/editing';
import { designJsonSchema } from '../rules/schema/design';
import { designUpdate } from './design-update';
import { designWrites, readDesignPage } from './design';
import { localize } from './i18n';
import { PAGE_TYPES } from './page-types';
import { mayWrite } from './permissions';
import { type StoredFieldKind, storedFieldKinds } from './stored-fields';

type JournalEntryPage = foundry.documents.JournalEntryPage;

let kinds: Record<string, StoredFieldKind> | undefined;
const designFieldKinds = (): Record<string, StoredFieldKind> => (kinds ??= storedFieldKinds(designJsonSchema()));

/** An edit the rules made, before it is written. */
export type AppliedEdit = Extract<EditResult, { ok: true }>;

/**
 * Makes one edit to the design on a page and writes it, GM only. `onApplied` hears of an edit the rules made before
 * the update is sent, since the update draws the page's sheets again before it resolves. The design is read inside the page's write queue, so
 * an edit always starts from what the one before it wrote. A refused edit writes nothing and comes back with the
 * rules' reasons. Undefined when nothing could be written: no GM, a design that does not parse, or an update that
 * Foundry did not make.
 */
export async function commitDesignEdit(
    page: JournalEntryPage,
    edit: Edit,
    onApplied: (applied: AppliedEdit) => void = () => undefined,
): Promise<EditResult | undefined> {
    if (!mayWrite()) return undefined;
    return designWrites(page.uuid, async () => {
        const reading = readDesignPage(page);
        if (!reading.ok) return undefined;
        const result = applyEdit(reading.design, edit);
        if (result.ok) onApplied(result);
        if (!result.ok || result.changed.length === 0) return result;
        const update = designUpdate(result.design, result.changed, designFieldKinds(), _replace);
        // A rejected update (the server refused it, or the connection dropped) is a write that did not happen.
        const updated = await page.update(update).catch((error: unknown) => {
            console.error(error);
            return undefined;
        });
        return updated ? result : undefined;
    });
}

/** A new design journal, GM only like every design, holding the rules' blank design. Gives its design page. */
export async function createDesign(name: string): Promise<JournalEntryPage | undefined> {
    if (!mayWrite()) return undefined;
    const entry = await foundry.documents.JournalEntry.implementation.create({
        name,
        ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
        pages: [{ name: localize('Editor.Design.Label'), type: PAGE_TYPES.design, system: blankDesign() }],
    });
    return entry?.pages.find(({ type }) => type === PAGE_TYPES.design);
}
