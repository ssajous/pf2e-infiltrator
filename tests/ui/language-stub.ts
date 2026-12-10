import { readFileSync } from 'node:fs';
import { vi } from 'vitest';

/** The module's language file. */
export const language = JSON.parse(readFileSync(new URL('../../public/lang/en.json', import.meta.url), 'utf8'));

function lookUp(key: string): string {
    const found = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], language);
    return typeof found === 'string' ? found : key;
}

/** Foundry's `game.i18n` over the real language file: `format` fills `{key}` as `client/helpers/localization.mjs` does. */
export function stubLanguage(): void {
    vi.stubGlobal('game', {
        i18n: {
            localize: lookUp,
            format: (key: string, data: Record<string, string | number>) =>
                lookUp(key).replace(/{(\w+)}/g, (match, name: string) => (name in data ? String(data[name]) : match)),
        },
    });
}
