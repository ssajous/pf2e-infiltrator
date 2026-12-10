import { MODULE_ID } from '../constants';
import { langKey } from './i18n';
import { mayWrite } from './permissions';

/** The GM view's two layouts (focus mode spec section 5.1): the list and one focused item, or every panel at once. */
export const GM_VIEW_LAYOUTS = ['focus', 'full'] as const;
export type GmViewLayout = (typeof GM_VIEW_LAYOUTS)[number];

export const isGmViewLayout = (value: unknown): value is GmViewLayout =>
    GM_VIEW_LAYOUTS.some((layout) => layout === value);

/**
 * The module's settings, by key: the world settings of spec section 14, and each user's own GM view layout (focus
 * mode spec section 5.6), which is remembered per user and not shared. The other settings join this table.
 */
const SETTINGS = {
    /** The run journal the GM view, the API and the keybinding act on by default. Empty when there is none. */
    activeRun: { scope: 'world', config: false, type: String, default: '' },
    /** Every chat card the module posts, the card registry's (`chat/cards-model.ts`, spec section 11). */
    chatCards: { scope: 'world', config: true, type: Boolean, default: true },
    /** The status strip on player cards: the band line, the party's Edge Points, the visible AP number (spec 14). */
    stripBand: { scope: 'world', config: true, type: Boolean, default: true },
    stripEdgePoints: { scope: 'world', config: true, type: Boolean, default: true },
    stripVisibleAp: { scope: 'world', config: true, type: Boolean, default: false },
    gmViewLayout: { scope: 'user', config: false, type: String, default: 'focus' satisfies GmViewLayout },
} satisfies Record<string, Omit<SettingConfig, 'name' | 'hint'>>;

type SettingKey = keyof typeof SETTINGS;

/** Every setting the module registers, for checking that each is worded. */
export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

/** What the status strip on player cards shows, by the world settings. */
export interface StripSettings {
    band: boolean;
    edgePoints: boolean;
    visibleAp: boolean;
}

const isOn = (key: SettingKey): boolean => game.settings.get(MODULE_ID, key) === true;

export function stripSettings(): StripSettings {
    return { band: isOn('stripBand'), edgePoints: isOn('stripEdgePoints'), visibleAp: isOn('stripVisibleAp') };
}

/** The settings whose change redraws the player cards. */
export const STRIP_SETTING_KEYS: readonly string[] = (['stripBand', 'stripEdgePoints', 'stripVisibleAp'] as const).map(
    (key) => `${MODULE_ID}.${key}`,
);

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

/** The GM view layout this user last chose; focus for one who has not chosen. */
export function gmViewLayout(): GmViewLayout {
    const value = game.settings.get(MODULE_ID, 'gmViewLayout' satisfies keyof typeof SETTINGS);
    return isGmViewLayout(value) ? value : 'focus';
}

/** Any user may keep their own layout: the setting is theirs, not the world's. */
export async function setGmViewLayout(layout: GmViewLayout): Promise<void> {
    await game.settings.set(MODULE_ID, 'gmViewLayout' satisfies keyof typeof SETTINGS, layout);
}
