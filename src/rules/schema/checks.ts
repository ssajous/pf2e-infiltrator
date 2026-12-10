import { z } from 'zod';
import { DEFINITIONS } from './definitions';
import { DC_ADJUSTMENTS, type DcAdjustment } from '../dc-table';
import { kindUnion } from '../kinds';
import {
    degreeSchema,
    imagePathSchema,
    longTextSchema,
    nameSchema,
    ownIdSchema,
    slugSchema,
    textSchema,
} from './common';
import { conditionSchema } from './conditions';
import { fieldMeta, withChoiceWords } from './field-meta';
import { effectsSchema } from './effects';

// Slugs as pf2e 8.7.0 spells them: CORE_SKILL_SLUGS and SAVE_TYPES in src/module/actor/values.ts.
export const SKILLS = [
    'acrobatics',
    'arcana',
    'athletics',
    'crafting',
    'deception',
    'diplomacy',
    'intimidation',
    'medicine',
    'nature',
    'occultism',
    'performance',
    'religion',
    'society',
    'stealth',
    'survival',
    'thievery',
] as const;
export const SAVES = ['fortitude', 'reflex', 'will'] as const;

/** What a check option rolls. */
const rollKinds = {
    skill: { skill: z.enum(SKILLS) },
    perception: {},
    save: { save: z.enum(SAVES) },
    lore: { name: nameSchema },
    flat: {},
    /** A pf2e action by slug, as `[[/act]]` takes it (src/module/system/text-editor.ts in pf2e 8.7.0). */
    action: { action: slugSchema, variant: slugSchema.optional() },
    /** A Strike. The option's DC is the Armor Class. */
    strike: {},
};
// What the module already calls the rolls that are not a pf2e skill or save, on the cards.
const rollSchema = kindUnion(rollKinds, {
    choiceWords: { perception: 'Roll.Perception', flat: 'Roll.Flat', strike: 'Roll.Strike' },
});

export const DC_ADJUSTMENT_NAMES = Object.keys(DC_ADJUSTMENTS) as [DcAdjustment, ...DcAdjustment[]];

const dcKinds = {
    fixed: { value: z.int() },
    /** The level-based DC for the party's level, with a named adjustment. */
    level: { adjustment: z.enum(DC_ADJUSTMENT_NAMES).default('standard') },
};
export const dcSchema = kindUnion(dcKinds).meta({ id: DEFINITIONS.dc });
export type Dc = z.infer<typeof dcSchema>;

const DIFFICULTY_TAGS = ['easier', 'harder', 'none'] as const;
export type DifficultyTag = (typeof DIFFICULTY_TAGS)[number];

export const checkOptionSchema = z
    .strictObject({
        /** Unique within the element that offers the option. */
        id: ownIdSchema('option'),
        roll: rollSchema,
        dc: dcSchema.prefault({ kind: 'level' }),
        approach: textSchema,
        /** `auto` compares the DC with the party's level-based DC. */
        difficulty: withChoiceWords(z.enum([...DIFFICULTY_TAGS, 'auto']), {
            easier: 'Card.Difficulty.easier',
            harder: 'Card.Difficulty.harder',
        }).default('auto'),
        /** Ask `rollsSecret` whether the check is rolled in secret: an activity's trait can also make it so. */
        secret: z.boolean().default(false),
        onSuccess: effectsSchema,
        /** The first entry whose condition holds replaces the DC. */
        dcOverrides: z
            .array(
                z.strictObject({ when: conditionSchema, dc: dcSchema }).register(fieldMeta, { starts: 'optionsOwnDc' }),
            )
            .default([]),
        closedWhen: conditionSchema.optional().register(fieldMeta, { starts: 'neverHolds' }),
    })
    .meta({ id: DEFINITIONS.checkOption });
export type CheckOption = z.infer<typeof checkOptionSchema>;

const resultShape = { gmText: longTextSchema, playerText: longTextSchema, effects: effectsSchema };

const resultSchema = z.strictObject(resultShape).meta({ id: DEFINITIONS.result });
export type Result = z.infer<typeof resultSchema>;

/**
 * `fakeAs` is the degree the players are shown instead of the real one. Awareness Points from a preparation result
 * go to the hidden pool whatever an effect's `pool` says, because players must not learn from a number what their
 * preparation cost them.
 */
const preparationResultSchema = z.strictObject({ ...resultShape, fakeAs: degreeSchema.optional() });

const resultsByDegree = <Result extends z.ZodType>(result: Result) => z.partialRecord(degreeSchema, result).default({});

/**
 * Results by degree of success. A critical degree left out uses the plain degree's result (`resultFor`); a success or
 * a failure left out has nothing beyond the core result.
 */
export const resultsSchema = resultsByDegree(resultSchema);
export type Results = z.infer<typeof resultsSchema>;

export const preparationResultsSchema = resultsByDegree(preparationResultSchema);

/**
 * What complications and opportunities share, after the id that each has for itself. Without check options,
 * resolving one applies `automaticResult`.
 */
export const sideEventShape = {
    name: nameSchema,
    art: imagePathSchema,
    gmText: longTextSchema,
    playerText: longTextSchema,
    options: z.array(checkOptionSchema).default([]),
    results: resultsSchema,
    automaticResult: resultSchema.optional(),
};
