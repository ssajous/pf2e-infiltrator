import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { targetLabel } from '../../src/ui/roll-labels';
import { stubLanguage } from './language-stub';

describe('targetLabel', () => {
    beforeEach(stubLanguage);
    afterEach(() => vi.unstubAllGlobals());

    it('calls the number a Strike is made against an AC, and any other a DC', () => {
        expect(targetLabel({ kind: 'strike' })).toBe('AC');
        expect(targetLabel({ kind: 'skill', skill: 'stealth' })).toBe('DC');
        expect(targetLabel({ kind: 'perception' })).toBe('DC');
    });
});
