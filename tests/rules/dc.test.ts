import { describe, expect, it } from 'vitest';
import { resolveDc, resolveDifficulty } from '../../src/rules/dc';
import type { Party } from '../../src/rules/party';
import type { CheckOption, Dc } from '../../src/rules/schema/checks';
import { facts } from './helpers';

// Level 5 has a level-based DC of 20 (GM Core Difficulty Classes, https://2e.aonprd.com/Rules.aspx?ID=2627).
const party: Party = { level: 5, members: [] };
const PARTY_LEVEL_DC = 20;

const fixed = (value: number): Dc => ({ kind: 'fixed', value });
const level = (adjustment: Extract<Dc, { kind: 'level' }>['adjustment'] = 'standard'): Dc => ({
    kind: 'level',
    adjustment,
});
const afterFirstSuccess = { kind: 'successOnObstacle', obstacle: 'lock' } as const;
const lockOpened = facts({ successOnObstacle: (obstacle) => obstacle === 'lock' });
const quiet = { facts: facts(), dcIncrease: 0 };

type Rolled = Pick<CheckOption, 'roll' | 'dc' | 'dcOverrides'>;

function option(dc: Dc, dcOverrides: CheckOption['dcOverrides'] = []): Rolled {
    return { roll: { kind: 'flat' }, dc, dcOverrides };
}

describe('resolveDc', () => {
    it('uses a fixed DC whatever the party level', () => {
        expect(resolveDc(option(fixed(27)), party, quiet)).toEqual({ beforeIncrease: 27, value: 27 });
    });

    it.each([
        ['incrediblyEasy', 10],
        ['veryEasy', 15],
        ['easy', 18],
        ['standard', 20],
        ['hard', 22],
        ['veryHard', 25],
        ['incrediblyHard', 30],
    ] as const)('adjusts the level-based DC for %s to %i', (adjustment, expected) => {
        expect(resolveDc(option(level(adjustment)), party, quiet).value).toBe(expected);
    });

    it('follows the party level', () => {
        expect(resolveDc(option(level('hard')), { level: 12, members: [] }, quiet).value).toBe(32);
    });

    it('replaces the DC with an override whose condition holds', () => {
        const drops = option(fixed(24), [{ when: afterFirstSuccess, dc: level('easy') }]);
        expect(resolveDc(drops, party, quiet).value).toBe(24);
        expect(resolveDc(drops, party, { facts: lockOpened, dcIncrease: 0 }).value).toBe(18);
    });

    it('takes the first override that holds, not the last', () => {
        const overrides = [
            { when: { kind: 'apAtLeast', ap: 99 } as const, dc: fixed(1) },
            { when: afterFirstSuccess, dc: fixed(15) },
            { when: afterFirstSuccess, dc: fixed(10) },
        ];
        expect(resolveDc(option(fixed(24), overrides), party, { facts: lockOpened, dcIncrease: 0 }).value).toBe(15);
    });

    it('never adds the DC increase to the Armor Class a Strike is made against', () => {
        const overrides = [{ when: afterFirstSuccess, dc: fixed(16) }];
        const strike = { ...option(fixed(18), overrides), roll: { kind: 'strike' as const } };
        expect(resolveDc(strike, party, { facts: facts(), dcIncrease: 2 })).toEqual({ beforeIncrease: 18, value: 18 });
        expect(resolveDc(strike, party, { facts: lockOpened, dcIncrease: 2 })).toEqual({
            beforeIncrease: 16,
            value: 16,
        });
    });

    it('adds the DC increase in force last, on top of an override', () => {
        const drops = option(fixed(24), [{ when: afterFirstSuccess, dc: level('easy') }]);
        expect(resolveDc(drops, party, { facts: lockOpened, dcIncrease: 2 })).toEqual({
            beforeIncrease: 18,
            value: 20,
        });
        expect(resolveDc(drops, party, { facts: facts(), dcIncrease: 1 })).toEqual({ beforeIncrease: 24, value: 25 });
    });
});

describe('resolveDifficulty', () => {
    const tagged = (difficulty: CheckOption['difficulty'], dc: Dc, dcOverrides: CheckOption['dcOverrides'] = []) => ({
        difficulty,
        ...option(dc, dcOverrides),
    });

    it.each(['easier', 'harder', 'none'] as const)('keeps a tag of %s set by hand, whatever the DC', (tag) => {
        expect(resolveDifficulty(tagged(tag, fixed(PARTY_LEVEL_DC + 9)), party, facts())).toBe(tag);
        expect(resolveDifficulty(tagged(tag, fixed(PARTY_LEVEL_DC - 9)), party, facts())).toBe(tag);
    });

    it.each([
        [PARTY_LEVEL_DC - 1, 'easier'],
        [PARTY_LEVEL_DC, 'none'],
        [PARTY_LEVEL_DC + 1, 'harder'],
    ] as const)('tags a DC of %i as %s for a level 5 party on auto', (dc, tag) => {
        expect(resolveDifficulty(tagged('auto', fixed(dc)), party, facts())).toBe(tag);
    });

    it('tags level-based DCs by their adjustment on auto', () => {
        expect(resolveDifficulty(tagged('auto', level('easy')), party, facts())).toBe('easier');
        expect(resolveDifficulty(tagged('auto', level()), party, facts())).toBe('none');
        expect(resolveDifficulty(tagged('auto', level('veryHard')), party, facts())).toBe('harder');
    });

    it('follows an override on auto', () => {
        const drops = tagged('auto', level('hard'), [{ when: afterFirstSuccess, dc: level('easy') }]);
        expect(resolveDifficulty(drops, party, facts())).toBe('harder');
        expect(resolveDifficulty(drops, party, lockOpened)).toBe('easier');
    });
});
