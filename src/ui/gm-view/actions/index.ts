import { ATTENTION_ACTIONS } from './attention';
import type { GmViewAction } from './data';
import { OBJECTIVE_ACTIONS } from './objectives';
import { STRIP_ACTIONS } from './strip';

/** Every GM view button, by its `data-action`, grouped by the part of the window it sits in. */
export const GM_VIEW_ACTIONS: Record<string, GmViewAction> = {
    ...STRIP_ACTIONS,
    ...OBJECTIVE_ACTIONS,
    ...ATTENTION_ACTIONS,
};
