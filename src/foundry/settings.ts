import { MODULE_ID } from '../constants';
import { langKey } from './i18n';

/** World settings, by key (spec section 14). The other settings join this table. */
const SETTINGS = {
    /** The run journal the GM view, the API and the keybinding act on by default. Empty when there is none. */
    activeRun: { scope: 'world', config: false, type: String, default: '' },
} satisfies Record<string, Omit<SettingConfig, 'name' | 'hint'>>;

type SettingKey = keyof typeof SETTINGS;

export function registerSettings(): void {
    for (const [key, config] of Object.entries(SETTINGS)) {
        game.settings.register(MODULE_ID, key, {
            ...config,
            name: langKey(`Settings.${key}.Name`),
            hint: langKey(`Settings.${key}.Hint`),
        });
    }
}

function stringSetting(key: SettingKey): string {
    const value = game.settings.get(MODULE_ID, key);
    return typeof value === 'string' ? value : '';
}

/** The id of the active run journal, or an empty string. */
export const activeRunId = (): string => stringSetting('activeRun');

export async function setActiveRun(runJournalId: string): Promise<void> {
    await game.settings.set(MODULE_ID, 'activeRun', runJournalId);
}
