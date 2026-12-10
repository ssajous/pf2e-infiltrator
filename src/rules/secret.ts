import type { CheckOption } from './schema/checks';
import type { Activity } from './schema/preparation';

/** pf2e's trait that makes a check secret. */
export const SECRET_TRAIT = 'secret';

/**
 * Whether an option's check is rolled in secret: the option says so itself, or the preparation activity that offers
 * it carries the secret trait. This is the one place that rule lives; a design need not say it twice.
 */
export function rollsSecret(option: Pick<CheckOption, 'secret'>, activity?: Pick<Activity, 'traits'>): boolean {
    return option.secret || (activity?.traits.includes(SECRET_TRAIT) ?? false);
}
