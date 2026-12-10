import { MODULE_ID } from '../constants';
import { langKey } from './i18n';
import { mayWrite } from './permissions';

/** World settings, by key (spec section 14). The other settings join this table. */
const SETTINGS = {
    /** The run journal the GM view, the API and the keybinding act on by default. Empty when there is none. */
    activeRun: { scope: 'world', config: false, type: String, default: '' },
    /** Chat cards for band changes, round ends, timers, failure and success (spec section 11). */
    chatCards: { scope: 'world', config: true, type: Boolean, default: true },
} satisfies Record<string, Omit<SettingConfig, 'name' | 'hint'>>;

export function registerSettings(): void {
    for (const [key, config] of Object.entries(SETTINGS)) {
        game.settings.register(MODULE_ID, key, {
            ...config,
            name: langKey(`Settings.${key}.Name`),
            hint: langKey(`Settings.${key}.Hint`),
        });
    }
}

/** The id of the active run journal, or an empty string when there is none. */
export function activeRunId(): string {
    const value = game.settings.get(MODULE_ID, 'activeRun' satisfies keyof typeof SETTINGS);
    return typeof value === 'string' ? value : '';
}

/** Whether the module posts chat cards. */
export function chatCardsOn(): boolean {
    return game.settings.get(MODULE_ID, 'chatCards' satisfies keyof typeof SETTINGS) !== false;
}

export async function setActiveRun(runJournalId: string): Promise<void> {
    if (!mayWrite()) return;
    await game.settings.set(MODULE_ID, 'activeRun' satisfies keyof typeof SETTINGS, runJournalId);
}
