import type { z } from 'zod';
import { DC_ADJUSTMENTS, type DcAdjustment } from '../dc-table';
import { checkOptionSchema } from '../schema/checks';
import { idAllocator } from './ids';
import { type Notes, note } from './notes';
import { type SourceSkill, type SourceSkillCheck, inOrder } from './source';

type OptionInput = z.input<typeof checkOptionSchema>;
type RollInput = OptionInput['roll'];
type DcInput = NonNullable<OptionInput['dc']>;

/** The design's own list of what a check option can roll, so a statistic is checked against the one source. */
const rollSchema = checkOptionSchema.shape.roll;

// The source offers every pf2e skill and Perception (its `extendedSkills`), and names Lores by slug.
const PERCEPTION = 'perception';

/** A Lore's name from its slug, so that pf2e's slug of the name gives the slug back: `banking-lore` is Banking Lore. */
function loreName(slug: string): string {
    return slug
        .split('-')
        .filter((word) => word !== '')
        .map((word) => word[0].toUpperCase() + word.slice(1))
        .join(' ');
}

function statisticRoll(statistic: string): RollInput | undefined {
    if (statistic === PERCEPTION) return { kind: 'perception' };
    const skill = { kind: 'skill', skill: statistic };
    return rollSchema.safeParse(skill).success ? (skill as RollInput) : undefined;
}

function rollOf(skill: SourceSkill, check: SourceSkillCheck, element: string, notes: Notes): RollInput | undefined {
    if (skill.action)
        return { kind: 'action', action: skill.action, ...(skill.variant ? { variant: skill.variant } : {}) };
    if (!skill.skill) {
        notes.push(note('checkWithoutStatistic', element, { check: check.id, skill: skill.id }));
        return undefined;
    }
    if (skill.lore) return { kind: 'lore', name: loreName(skill.skill) };
    const roll = statisticRoll(skill.skill);
    if (!roll)
        notes.push(note('unknownStatistic', element, { check: check.id, skill: skill.id, statistic: skill.skill }));
    return roll;
}

/** The easiest adjustment the GM could pick at the table. With none to pick, the DC stands as it is. */
function easiest(choices: DcAdjustment[]): DcAdjustment {
    return choices.reduce<DcAdjustment>(
        (easiest, choice) => (DC_ADJUSTMENTS[choice] < DC_ADJUSTMENTS[easiest] ? choice : easiest),
        choices[0] ?? 'standard',
    );
}

// The module adds the adjustment to a fixed DC as well (its `getDCAdjustmentNumber`), and reads a missing fixed DC
// as 0. A difficulty it never set is level-based, the data model's initial value.
function dcOf(difficulty: SourceSkill['difficulty'], adjustment: DcAdjustment): DcInput {
    if (difficulty?.leveledDC ?? true) return { kind: 'level', adjustment };
    return { kind: 'fixed', value: (difficulty?.DC ?? 0) + DC_ADJUSTMENTS[adjustment] };
}

/**
 * One check option for each skill of each group of checks, in order. A skill id repeats from group to group, so an
 * option whose skill id is taken gets the group's id in front.
 */
export function checkOptions(checks: Record<string, SourceSkillCheck>, element: string, notes: Notes): OptionInput[] {
    const optionId = idAllocator(notes, 'option', element);
    return inOrder(checks).flatMap((check) => {
        const adjustment = easiest(check.dcAdjustments);
        return inOrder(check.skills).flatMap((skill): OptionInput[] => {
            const roll = rollOf(skill, check, element, notes);
            if (!roll) return [];
            const id = optionId(skill.id, `${check.id}-${skill.id}`);
            if (skill.label !== '') notes.push(note('labelNotCarried', element, { option: id, label: skill.label }));
            if (skill.action && skill.skill)
                notes.push(note('actionStatisticDropped', element, { option: id, statistic: skill.skill }));
            if (check.dcAdjustments.length > 1)
                notes.push(
                    note('dcAdjustmentChosen', element, {
                        option: id,
                        chosen: adjustment,
                        choices: check.dcAdjustments,
                    }),
                );
            return [{ id, roll, dc: dcOf(skill.difficulty ?? check.difficulty, adjustment) }];
        });
    });
}

/** The descriptions of the groups of checks, which the design keeps in the element's GM text. */
export const checkDescriptions = (checks: Record<string, SourceSkillCheck>): string[] =>
    inOrder(checks).map(({ description }) => description);

/** Rich text parts as one, leaving out the empty ones. */
export const joinText = (...parts: string[]): string => parts.filter((part) => part !== '').join('');
