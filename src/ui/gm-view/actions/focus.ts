import { isGmViewLayout } from '../../../foundry/settings';
import type { GmView } from '../gm-view';
import { type FocusKey, focusKeyText, parseFocusKey } from '../models/focus';
import { type GmViewAction, dataOf } from './data';

/**
 * Notes that the GM resolved the focused Needs you item from its own pane, so that the render after it stops waiting
 * moves focus on (focus mode spec section 5.6). Called before the write, since the render the write causes can come
 * before the write's promise settles.
 */
export function noteResolved(view: GmView, key: FocusKey): void {
    if (isFocused(view, key)) view.resolvedFromFocus = key;
}

/**
 * Notes that the GM removed the focused item from its own pane, so that the render after it is gone goes back to the
 * item before it instead of saying it was lost. Called before the write, as `noteResolved` is.
 */
export function noteRemoved(view: GmView, key: FocusKey): void {
    if (isFocused(view, key)) view.removedFromFocus = key;
}

const isFocused = (view: GmView, key: FocusKey): boolean =>
    view.focused !== undefined && focusKeyText(view.focused) === focusKeyText(key);

/** The focus layout's list and the layout toggle. */
export const FOCUS_ACTIONS: Record<string, GmViewAction> = {
    async focusItem(_event, target) {
        const key = parseFocusKey(dataOf(target, 'key'));
        if (key) await this.focusOn(key);
    },
    async toggleGroup(_event, target) {
        const group = dataOf(target, 'group');
        if (!this.collapsedToggles.delete(group)) this.collapsedToggles.add(group);
        await this.render({ parts: ['list'] });
    },
    async setLayout(_event, target) {
        const layout = dataOf(target, 'layout');
        if (isGmViewLayout(layout)) await this.setLayout(layout);
    },
};
