import { localize } from '../../foundry/i18n';
import type { PartyMember } from '../../rules/party';
import { templatePath } from '../templates';
import { type QuickCreated, quickCreated } from './models/quick-create';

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
    });
    if (!form) return undefined;
    const created = quickCreated(form, poisoned);
    if (!created) ui.notifications.warn(localize('GmView.EdgePoints.NeedsName'));
    return created;
}
