import { registerDataModels } from './foundry/data-models';
import { registerSettings } from './foundry/settings';

Hooks.once('init', () => {
    registerDataModels();
    registerSettings();
});
