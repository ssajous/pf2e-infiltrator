import { afterEach, describe, expect, it, vi } from 'vitest';
import { mayWrite } from '../../src/foundry/permissions';

function asUser(isGM: boolean) {
    const warn = vi.fn();
    vi.stubGlobal('game', { user: { isGM }, i18n: { localize: (key: string) => key } });
    vi.stubGlobal('ui', { notifications: { warn } });
    return warn;
}

describe('mayWrite', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('lets a GM write, silently', () => {
        const warn = asUser(true);
        expect(mayWrite()).toBe(true);
        expect(warn).not.toHaveBeenCalled();
    });

    it('stops a player and says why', () => {
        const warn = asUser(false);
        expect(mayWrite()).toBe(false);
        expect(warn).toHaveBeenCalledWith('PF2EInfiltrator.Errors.GmOnly');
    });
});
