import { describe, expect, it } from 'vitest';
import { changesParty } from '../../src/foundry/party-changes';

describe('changesParty', () => {
    it('counts a change of membership on the party, and of name on the party or a character', () => {
        expect(changesParty('party', { system: { details: { members: [] } } })).toBe(true);
        expect(changesParty('party', { name: 'The Crew' })).toBe(true);
        expect(changesParty('character', { name: 'Asha' })).toBe(true);
    });

    it('counts a change of level on a character', () => {
        expect(changesParty('character', { system: { details: { level: { value: 4 } } } })).toBe(true);
    });

    it('ignores everything else', () => {
        expect(changesParty('character', { system: { attributes: { hp: { value: 3 } } } })).toBe(false);
        expect(changesParty('party', { system: { campaign: {} } })).toBe(false);
        expect(changesParty('npc', { name: 'A guard' })).toBe(false);
        expect(changesParty('character', {})).toBe(false);
    });
});
