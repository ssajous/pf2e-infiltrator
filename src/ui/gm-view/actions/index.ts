import { localize } from '../../../foundry/i18n';
import { ATTENTION_ACTIONS } from './attention';
import type { GmViewAction } from './data';
import { CARD_ACTIONS } from './cards';
import { EDGE_POINT_ACTIONS } from './edge-points';
import { FOCUS_ACTIONS } from './focus';
import { IMPROVISED_ACTIONS } from './improvised';
import { OBJECTIVE_ACTIONS } from './objectives';
import { PREPARATION_ACTIONS } from './preparation';
import { STRIP_ACTIONS } from './strip';

/**
 * A button handler that never ends in an unhandled rejection: Foundry calls handlers without awaiting them, so a
 * failure is logged and the GM told here, once for every button.
 */
export const reported = (action: GmViewAction): GmViewAction =>
    async function (this: ThisParameterType<GmViewAction>, event, target) {
        try {
            await action.call(this, event, target);
        } catch (error) {
            console.error(error);
            ui.notifications.error(localize('Errors.ActionFailed'));
        }
    };

/** Every GM view button, by its `data-action`, grouped by the part of the window it sits in. */
const ACTIONS: Record<string, GmViewAction> = {
    ...STRIP_ACTIONS,
    ...FOCUS_ACTIONS,
    ...OBJECTIVE_ACTIONS,
    ...ATTENTION_ACTIONS,
    ...EDGE_POINT_ACTIONS,
    ...IMPROVISED_ACTIONS,
    ...PREPARATION_ACTIONS,
    ...CARD_ACTIONS,
};

export const GM_VIEW_ACTIONS: Record<string, GmViewAction> = Object.fromEntries(
    Object.entries(ACTIONS).map(([name, action]) => [name, reported(action)]),
);
