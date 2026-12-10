import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SETTING_KEYS } from '../../src/foundry/settings';

const language = JSON.parse(readFileSync(new URL('../../public/lang/en.json', import.meta.url), 'utf8'));

describe('the world settings', () => {
    it('are the five of spec section 14', () => {
        expect([...SETTING_KEYS].sort()).toEqual(
            ['activeRun', 'chatCards', 'stripBand', 'stripEdgePoints', 'stripVisibleAp'].sort(),
        );
    });

    it('each have a name and a hint in the language file', () => {
        const settings = language.PF2EInfiltrator.Settings;
        expect(SETTING_KEYS.filter((key) => !settings[key]?.Name || !settings[key]?.Hint)).toEqual([]);
    });
});
