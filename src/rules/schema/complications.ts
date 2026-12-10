import { z } from 'zod';
import { kindUnion } from '../kinds';
import { sideEventShape } from './checks';
import {
    awaitedThreshold,
    degreeSchema,
    optionOf,
    ownIdSchema,
    pointerTo,
    positiveCountSchema,
    scaledNumberSchema,
} from './common';
import { withChoiceWords } from './field-meta';
import { conditionSchema } from './conditions';

/** What flags a complication for the GM by itself. The GM can always trigger one by hand. */
const triggerKinds = {
    thresholdFirstReached: { threshold: awaitedThreshold() },
    thresholdEveryTime: { threshold: awaitedThreshold() },
    /** A critical failure on the obstacle, or only on one of its options when `option` is given. */
    criticalFailure: { obstacle: pointerTo('obstacle'), option: optionOf('obstacle').optional() },
    round: { round: positiveCountSchema },
};
const triggerSchema = kindUnion(triggerKinds);
export type Trigger = z.infer<typeof triggerSchema>;

/**
 * The degree for one share of successes among the PCs who rolled. The four shares do not overlap (`fewerThanHalf`
 * is at least one success, `none` is zero), so the order of the rules does not matter.
 */
const groupScoringRuleSchema = z.strictObject({
    successes: z.enum(['moreThanHalf', 'exactlyHalf', 'fewerThanHalf', 'none']),
    degree: degreeSchema,
});
export type GroupScoringRule = z.infer<typeof groupScoringRuleSchema>;

/** Who rolls. */
const rollerKinds = {
    /** One PC rolls, and the others may Aid. */
    onePc: {},
    everyPc: {},
    /** Every PC rolls, and the rule for their share of successes gives the one degree that applies. */
    groupScored: { rules: z.array(groupScoringRuleSchema).min(1) },
};
// The GM view already words who rolls.
const rollersSchema = kindUnion(rollerKinds, { choiceLabels: 'GmView.Rollers' });

export const complicationSchema = z.strictObject({
    id: ownIdSchema('complication'),
    ...sideEventShape,
    /** With IP the complication is worked on like an obstacle. */
    ip: scaledNumberSchema.optional(),
    triggers: z.array(triggerSchema).default([]),
    /** A trigger only fires while this holds. */
    onlyIf: conditionSchema.optional(),
    rollers: rollersSchema.prefault({ kind: 'onePc' }),
    /**
     * The PCs who cannot work on obstacles until it is resolved. The default follows the core rule that the PCs
     * involved must overcome it first (GM Core pg. 196 to 199, https://2e.aonprd.com/Rules.aspx?ID=3067).
     */
    blocks: withChoiceWords(z.enum(['none', 'rollers', 'everyPc']), { everyPc: 'GmView.Rollers.everyPc' }).default(
        'rollers',
    ),
});
export type Complication = z.infer<typeof complicationSchema>;
