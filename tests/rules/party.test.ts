import { describe, expect, it } from 'vitest';
import { NO_PARTY, partyOfCharacters } from '../../src/rules/party';

describe('partyOfCharacters', () => {
    it('lists the characters as members and takes the rounded mean of their levels, as pf2e does', () => {
        expect(
            partyOfCharacters([
                { id: 'a', name: 'Asha', level: 3 },
                { id: 'b', name: 'Borin', level: 4 },
            ]),
        ).toEqual({
            members: [
                { id: 'a', name: 'Asha' },
                { id: 'b', name: 'Borin' },
            ],
            level: 4,
        });
        expect(
            partyOfCharacters([
                { id: 'a', name: 'Asha', level: 3 },
                { id: 'b', name: 'Borin', level: 3 },
                { id: 'c', name: 'Cyra', level: 4 },
            ])?.level,
        ).toBe(3);
    });

    it('is no party without characters', () => {
        expect(partyOfCharacters([])).toBeUndefined();
    });
});

describe('NO_PARTY', () => {
    it('has no members and works DCs out for level 1', () => {
        expect(NO_PARTY).toEqual({ members: [], level: 1 });
    });
});
