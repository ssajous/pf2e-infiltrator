// Roll links are pf2e inline checks, written as the text pf2e's enricher reads (pf2e 8.7.0,
// src/module/system/text-editor.ts: `@Check[...]` parameters are `key:value` parts split on `|`, `[[/act ...]]`
// options are whitespace-separated `key=value` pairs).
import { MODULE_ID } from '../constants';
import { byKind } from './kinds';
import type { CheckOption } from './schema/checks';
import { SECRET_TRAIT } from './secret';

type Roll = CheckOption['roll'];

/** The roll option a module roll link carries, so that a check message can be traced back to its option. */
export function rollOptionFor(run: string, element: string, option: string): string {
    return [MODULE_ID, run, element, option].join(':');
}

export interface RollLinkContext {
    /** The DC the check is rolled against, with its overrides and the DC increase in force already applied. */
    dc: number;
    secret: boolean;
    rollOption: string;
    /** The link text. */
    label: string;
    /** pf2e's own slug function (`game.pf2e.system.sluggify`), which a Lore's statistic name is built with. */
    sluggify: (text: string) => string;
}

export type RollLink = { kind: 'check'; text: string } | { kind: 'gmResolves' };

/** The statistic pf2e registers for a Lore of this name: its slug, with "lore" added unless it is already a word. */
export function loreStatistic(name: string, sluggify: (text: string) => string): string {
    const slug = sluggify(name);
    return /\blore\b/.test(slug) ? slug : `${slug}-lore`;
}

/**
 * A Lore's name from the statistic pf2e registers for it, so that `loreStatistic` gives the statistic back:
 * `banking-lore` is Banking Lore.
 */
export function loreName(statistic: string): string {
    return statistic
        .split('-')
        .filter((word) => word !== '')
        .map((word) => word[0].toUpperCase() + word.slice(1))
        .join(' ');
}

/** `showDC:gm` keeps the DC off the link for players (pf2e 8.7.0, src/scripts/ui/user-visibility.ts). */
function inlineCheck(statistic: string, context: RollLinkContext): RollLink {
    const parameters = [
        `type:${statistic}`,
        `dc:${context.dc}`,
        'showDC:gm',
        ...(context.secret ? [`traits:${SECRET_TRAIT}`] : []),
        `options:${context.rollOption}`,
    ];
    return { kind: 'check', text: `@Check[${parameters.join('|')}]{${context.label}}` };
}

function inlineAction(action: string, variant: string | undefined, context: RollLinkContext): RollLink {
    const options = [
        action,
        ...(variant ? [`variant=${variant}`] : []),
        `dc=${context.dc}`,
        'show-dc=gm',
        ...(context.secret ? [`traits=${SECRET_TRAIT}`] : []),
        `options=${context.rollOption}`,
    ];
    return { kind: 'check', text: `[[/act ${options.join(' ')}]]{${context.label}}` };
}

const linkFor = byKind<Roll, [context: RollLinkContext], RollLink>({
    skill: ({ skill }, context) => inlineCheck(skill, context),
    perception: (_roll, context) => inlineCheck('perception', context),
    save: ({ save }, context) => inlineCheck(save, context),
    lore: ({ name }, context) => inlineCheck(loreStatistic(name, context.sluggify), context),
    flat: (_roll, context) => inlineCheck('flat', context),
    action: ({ action, variant }, context) => inlineAction(action, variant, context),
    // pf2e has no inline Strike against a fixed Armor Class, so the GM resolves it with the result buttons.
    strike: () => ({ kind: 'gmResolves' }),
});

/** The inline check text for a check option, or that the GM resolves the roll because pf2e cannot link it. */
export function rollLink(roll: Roll, context: RollLinkContext): RollLink {
    return linkFor(roll, context);
}
