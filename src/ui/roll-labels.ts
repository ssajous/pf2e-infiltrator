import { format, localize } from '../foundry/i18n';
import { byKind } from '../rules/kinds';
import type { CheckOption } from '../rules/schema/checks';

type Roll = CheckOption['roll'];

/** pf2e's labels are language keys (`src/scripts/config/index.ts` in pf2e 8.7.0). */
const pf2eLabel = (key: string | undefined, fallback: string): string => (key ? game.i18n.localize(key) : fallback);

function actionLabel(action: string, variant: string | undefined): string {
    const known = game.pf2e.actions.get(action);
    const name = pf2eLabel(known?.name, action);
    const variantName = variant === undefined ? undefined : known?.variants.get(variant)?.name;
    return variantName
        ? format('Roll.ActionVariant', { action: name, variant: game.i18n.localize(variantName) })
        : name;
}

const labelOf = byKind<Roll, [], string>({
    skill: ({ skill }) => pf2eLabel(CONFIG.PF2E.skills[skill]?.label, skill),
    perception: () => localize('Roll.Perception'),
    save: ({ save }) => pf2eLabel(CONFIG.PF2E.saves[save], save),
    lore: ({ name }) => name,
    flat: () => localize('Roll.Flat'),
    action: ({ action, variant }) => actionLabel(action, variant),
    strike: () => localize('Roll.Strike'),
});

/** What the number a roll is made against is called: a Strike's is an Armor Class, every other roll's a DC. */
export const targetLabel = (roll: Roll): string => localize(roll.kind === 'strike' ? 'Card.Ac' : 'Card.Dc');

/** What a check option rolls, as the players read it. */
export const rollLabel = (roll: Roll): string => labelOf(roll);
