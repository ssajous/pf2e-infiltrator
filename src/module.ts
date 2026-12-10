import { registerDataModels } from './foundry/data-models';
import { registerSettings } from './foundry/settings';
import { registerKeybindings } from './ui/keybindings';
import { registerRefresh } from './ui/refresh';
import { registerRunJournalControls } from './ui/run-journal-controls';
import { registerSheets } from './ui/sheets/register';

Hooks.once('init', () => {
    registerDataModels();
    registerSettings();
    registerSheets();
    registerRefresh();
    registerRunJournalControls();
    registerKeybindings();
});
