import { MODULE_ID } from '../constants';
import { langKey, localize } from '../foundry/i18n';
import { runEntryOf } from '../foundry/run-store';
import { openGmView } from './gm-view/gm-view';

/** Opens the GM view of the active run, or says there is none. */
function openActiveRun(): boolean {
    const run = runEntryOf();
    if (run) openGmView(run);
    else ui.notifications.warn(localize('GmView.NoActiveRun'));
    return true;
}

/** Keybindings, GM only. Foundry accepts them during `init` only (`client/helpers/interaction/client-keybindings.mjs`). */
export function registerKeybindings(): void {
    game.keybindings.register(MODULE_ID, 'openGmView', {
        name: langKey('Keybindings.OpenGmView.Name'),
        hint: langKey('Keybindings.OpenGmView.Hint'),
        editable: [{ key: 'KeyI', modifiers: ['Alt'] }],
        restricted: true,
        onDown: openActiveRun,
    });
}
