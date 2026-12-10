import { localize } from '../../foundry/i18n';
import type { PartyMember } from '../../rules/party';
import { templatePath } from '../templates';
import { type QuickCreated, quickCreated } from './models/quick-create';

/**
 * Only a leaky Edge Point needs its hidden AP, so the field is required while the poison picked is leaky and not
 * otherwise; the form's own check then keeps it open until the field holds.
 */
function requireHiddenApWhenLeaky(element: HTMLElement): void {
    const kind = element.querySelector<HTMLSelectElement>('select[name=kind]');
    const hiddenAp = element.querySelector<HTMLInputElement>('input[name=hiddenAp]');
    if (!kind || !hiddenAp) return;
    const follow = () => {
        hiddenAp.required = kind.value === 'leaky';
    };
    follow();
    kind.addEventListener('change', follow);
}

/**
 * The quick-create form (spec section 10): only the name is needed, it has the focus, and Enter creates. The other
 * fields are optional. The form's own constraints (a name, hidden AP of at least 1) keep it open until they hold, so
 * nothing typed is lost. Undefined when the GM closes it.
 */
export async function askQuickEdgePoint(members: PartyMember[], poisoned: boolean): Promise<QuickCreated | undefined> {
    const content = await foundry.applications.handlebars.renderTemplate(templatePath('gm-view/quick-create.hbs'), {
        poisoned,
        members,
    });
    const form = await foundry.applications.api.DialogV2.input({
        window: { title: localize(poisoned ? 'GmView.EdgePoints.NewPoisoned' : 'GmView.EdgePoints.NewGood') },
        content,
        ok: { label: localize('GmView.EdgePoints.Create') },
        render: (_event, dialog) => requireHiddenApWhenLeaky(dialog.element),
    });
    if (!form) return undefined;
    const created = quickCreated(form, poisoned);
    if (!created) ui.notifications.warn(localize('GmView.EdgePoints.NeedsName'));
    return created;
}
