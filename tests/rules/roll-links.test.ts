import { describe, expect, it } from 'vitest';
import {
    type RollLinkContext,
    findRollOption,
    loreName,
    loreStatistic,
    parseRollOption,
    rollLink,
    rollOptionFor,
} from '../../src/rules/roll-links';
import type { CheckOption } from '../../src/rules/schema/checks';

type Roll = CheckOption['roll'];

// pf2e's own sluggify lower-cases and joins words with hyphens; this stand-in does the same for plain names.
const sluggify = (text: string): string => text.trim().toLowerCase().replace(/\s+/g, '-');

const context = (extra: Partial<RollLinkContext> = {}): RollLinkContext => ({
    dc: 21,
    secret: false,
    rollOption: 'pf2e-infiltrator:run1:wharf-door:talk-past',
    label: 'Roll',
    sluggify,
    ...extra,
});

const linkText = (roll: Roll, extra: Partial<RollLinkContext> = {}): string => {
    const link = rollLink(roll, context(extra));
    if (link.kind !== 'check') expect.fail(`expected a roll link, got ${JSON.stringify(link)}`);
    return link.text;
};

describe('rollOptionFor', () => {
    it('names the module, the run, the element and the option', () => {
        expect(rollOptionFor('run1', 'wharf-door', 'talk-past')).toBe('pf2e-infiltrator:run1:wharf-door:talk-past');
    });
});

describe('rollLink', () => {
    it('builds an inline check for a skill with the DC shown to the GM only and the roll option', () => {
        expect(linkText({ kind: 'skill', skill: 'deception' })).toBe(
            '@Check[type:deception|dc:21|showDC:gm|options:pf2e-infiltrator:run1:wharf-door:talk-past]{Roll}',
        );
    });

    it('adds the secret trait to a secret check', () => {
        expect(linkText({ kind: 'skill', skill: 'stealth' }, { secret: true })).toBe(
            '@Check[type:stealth|dc:21|showDC:gm|traits:secret|options:pf2e-infiltrator:run1:wharf-door:talk-past]{Roll}',
        );
    });

    it('rolls a save, Perception and a flat check by their pf2e statistic', () => {
        expect(linkText({ kind: 'save', save: 'reflex' })).toMatch(/^@Check\[type:reflex\|dc:21\|/);
        expect(linkText({ kind: 'perception' })).toMatch(/^@Check\[type:perception\|dc:21\|/);
        expect(linkText({ kind: 'flat' }, { dc: 9 })).toMatch(/^@Check\[type:flat\|dc:9\|showDC:gm\|/);
    });

    it('rolls a Lore by the statistic pf2e gives a Lore of that name', () => {
        expect(linkText({ kind: 'lore', name: 'Engineering Lore' })).toMatch(/^@Check\[type:engineering-lore\|/);
        expect(linkText({ kind: 'lore', name: 'Underworld' })).toMatch(/^@Check\[type:underworld-lore\|/);
    });

    it('builds an inline action with its variant, the DC shown to the GM only and the roll option', () => {
        expect(linkText({ kind: 'action', action: 'create-a-diversion', variant: 'gesture' })).toBe(
            '[[/act create-a-diversion variant=gesture dc=21 show-dc=gm options=pf2e-infiltrator:run1:wharf-door:talk-past]]{Roll}',
        );
    });

    it('builds an inline action without a variant, and marks a secret one with the trait', () => {
        expect(linkText({ kind: 'action', action: 'sneak' }, { secret: true })).toBe(
            '[[/act sneak dc=21 show-dc=gm traits=secret options=pf2e-infiltrator:run1:wharf-door:talk-past]]{Roll}',
        );
    });

    it('leaves to the GM an action, a variant or a Lore whose slug is not plain lower-case words', () => {
        expect(rollLink({ kind: 'action', action: 'sneak]]<img src=x>' }, context())).toEqual({ kind: 'gmResolves' });
        expect(rollLink({ kind: 'action', action: 'sneak', variant: 'a b' }, context())).toEqual({
            kind: 'gmResolves',
        });
        expect(rollLink({ kind: 'action', action: 'Sneak' }, context())).toEqual({ kind: 'gmResolves' });
        expect(rollLink({ kind: 'lore', name: '<b>Docks</b>' }, context({ sluggify: (text) => text }))).toEqual({
            kind: 'gmResolves',
        });
    });

    it('leaves a Strike to the GM, since pf2e has no inline Strike against a fixed AC', () => {
        expect(rollLink({ kind: 'strike' }, context())).toEqual({ kind: 'gmResolves' });
    });
});

describe('loreStatistic', () => {
    it('adds "lore" to a name that lacks the word, as pf2e names a Lore skill', () => {
        expect(loreStatistic('Underworld', sluggify)).toBe('underworld-lore');
        expect(loreStatistic('Engineering Lore', sluggify)).toBe('engineering-lore');
        expect(loreStatistic('Lore of the Docks', sluggify)).toBe('lore-of-the-docks');
    });
});

describe('parseRollOption', () => {
    it('reads back what rollOptionFor wrote', () => {
        expect(parseRollOption(rollOptionFor('run1', 'wharf-door', 'talk-past'))).toEqual({
            run: 'run1',
            element: 'wharf-door',
            option: 'talk-past',
        });
    });

    it('ignores any other roll option', () => {
        for (const other of [
            'secret',
            'check:statistic:stealth',
            'pf2e-infiltrator:run1:gate',
            'other:run1:gate:pick',
            'pf2e-infiltrator:run1:gate:pick:extra',
            'pf2e-infiltrator::gate:pick',
        ]) {
            expect(parseRollOption(other)).toBeUndefined();
        }
    });
});

describe('findRollOption', () => {
    it('finds the module roll option among a check message options', () => {
        expect(findRollOption(['check:type:skill', 7, 'pf2e-infiltrator:run1:gate:pick', 'secret'])).toEqual({
            run: 'run1',
            element: 'gate',
            option: 'pick',
        });
        expect(findRollOption(['check:type:skill'])).toBeUndefined();
    });
});

describe('loreName', () => {
    it('names a Lore from its statistic, so that the statistic of that name is the same again', () => {
        expect(loreName('banking-lore')).toBe('Banking Lore');
        for (const statistic of ['banking-lore', 'lore-of-the-docks', 'underworld-lore']) {
            expect(loreStatistic(loreName(statistic), sluggify)).toBe(statistic);
        }
    });
});
