import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SETTING_KEYS } from '../../src/foundry/settings';

const language = JSON.parse(readFileSync(new URL('../../public/lang/en.json', import.meta.url), 'utf8'));

describe('the module settings', () => {
    it('are the five world settings of spec section 14 and the GM view layout', () => {
        expect([...SETTING_KEYS].sort()).toEqual(
            ['activeRun', 'chatCards', 'stripBand', 'stripEdgePoints', 'stripVisibleAp', 'gmViewLayout'].sort(),
        );
    });

    it('each have a name and a hint in the language file', () => {
        const settings = language.PF2EInfiltrator.Settings;
        expect(SETTING_KEYS.filter((key) => !settings[key]?.Name || !settings[key]?.Hint)).toEqual([]);
    });
});
