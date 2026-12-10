import { ATTENTION_ACTIONS } from './attention';
import type { GmViewAction } from './data';
import { CARD_ACTIONS } from './cards';
import { EDGE_POINT_ACTIONS } from './edge-points';
import { OBJECTIVE_ACTIONS } from './objectives';
import { PREPARATION_ACTIONS } from './preparation';
import { STRIP_ACTIONS } from './strip';

/** Every GM view button, by its `data-action`, grouped by the part of the window it sits in. */
export const GM_VIEW_ACTIONS: Record<string, GmViewAction> = {
    ...STRIP_ACTIONS,
    ...OBJECTIVE_ACTIONS,
    ...ATTENTION_ACTIONS,
    ...EDGE_POINT_ACTIONS,
    ...PREPARATION_ACTIONS,
    ...CARD_ACTIONS,
};
