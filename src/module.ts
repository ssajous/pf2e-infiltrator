import { infiltratorApi } from './api/api';
import { MODULE_ID } from './constants';
import { registerDataModels } from './foundry/data-models';
import { registerSettings } from './foundry/settings';
import { registerApplyButtons } from './ui/chat/apply-button';
import { registerKeybindings } from './ui/keybindings';
import { registerRefresh } from './ui/refresh';
import { registerRunJournalControls } from './ui/run-journal-controls';
import { registerSheets } from './ui/sheets/register';
import { registerStarterDesignButton } from './ui/starter-design-button';

Hooks.once('init', () => {
    registerDataModels();
    registerSettings();
    registerSheets();
    registerRefresh();
    registerRunJournalControls();
    registerKeybindings();
    registerApplyButtons();
    registerStarterDesignButton();
    const module = game.modules.get(MODULE_ID);
    if (module) module.api = infiltratorApi();
});
