import { localize } from './i18n';

/**
 * Only GM users write documents (spec section 5): players never update one. Every function in `src/foundry/` that
 * writes calls this first, whoever calls it (a button, the macro API, a keybinding), and stops when it says no.
 */
export function mayWrite(): boolean {
    if (game.user.isGM) return true;
    ui.notifications.warn(localize('Errors.GmOnly'));
    return false;
}
