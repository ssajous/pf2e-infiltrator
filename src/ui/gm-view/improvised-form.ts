import { CORE_RESULTS } from '../../rules/core-results';
import type { Fields } from '../../rules/events';
import type { ImprovisedState } from '../../rules/reducer/state';
import { degreeSchema } from '../../rules/schema/common';
import type { Design } from '../../rules/schema/design';
import { localize } from '../../foundry/i18n';
import { templatePath } from '../templates';
import { effectFieldName, improvisedFormFields, objectiveChoices } from './models/improvised';

/** Without an objective the check is a tally only and earns no IP, so the IP fields are not offered (spec 5.8). */
function offerIpOnlyWithObjective(element: HTMLElement): void {
    const objective = element.querySelector<HTMLSelectElement>('select[name=objective]');
    const ipParts = element.querySelectorAll<HTMLElement>('.improvised-ip');
    if (!objective) return;
    const follow = () => {
        const tallyOnly = objective.value === '';
        for (const part of ipParts) {
            part.hidden = tallyOnly;
            // A hidden field still blocks the submit when its value is out of range; a disabled one is not checked.
            if (part instanceof HTMLInputElement) part.disabled = tallyOnly;
        }
    };
    follow();
    objective.addEventListener('change', follow);
}

function formContext(design: Design, existing?: ImprovisedState) {
    const effects = existing?.effects ?? CORE_RESULTS;
    return {
        name: existing?.name ?? '',
        objective: existing?.objective,
        objectives: objectiveChoices(design, existing?.objective),
        degrees: degreeSchema.options.map((degree) => ({
            label: localize(`Degree.${degree}`),
            ipField: effectFieldName('ip', degree),
            apField: effectFieldName('ap', degree),
            ...effects[degree],
        })),
    };
}

/**
 * The improvised check form (spec section 5.8): a name, what it counts toward, and what each degree does, starting
 * from the existing check or the core obstacle results. A new check gets a fresh id; an edit keeps its own, so the
 * same id replaces the definition. Undefined when the GM closes it.
 */
export async function askImprovisedCheck(
    design: Design,
    existing?: ImprovisedState,
): Promise<Fields<'improvisedCheck'> | undefined> {
    const content = await foundry.applications.handlebars.renderTemplate(
        templatePath('gm-view/improvised-form.hbs'),
        formContext(design, existing),
    );
    const form = await foundry.applications.api.DialogV2.input({
        window: { title: localize(existing ? 'GmView.Improvised.Edit' : 'GmView.Improvised.New') },
        content,
        ok: { label: localize(existing ? 'GmView.Improvised.Save' : 'GmView.Improvised.Create') },
        render: (_event, dialog) => offerIpOnlyWithObjective(dialog.element),
    });
    if (!form) return undefined;
    const fields = improvisedFormFields(form, existing?.id ?? foundry.utils.randomID());
    if (!fields) ui.notifications.warn(localize('GmView.Improvised.NeedsName'));
    return fields;
}
