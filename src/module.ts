import { registerDataModels } from './foundry/data-models';
import { registerSettings } from './foundry/settings';
import { registerApplyButtons } from './ui/chat/apply-button';
import { registerNewDesign } from './ui/editor/new-design';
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
    registerApplyButtons();
    registerNewDesign();
});
