import type { Design } from './schema/design';

/**
 * A run of this design opens in the preparation phase: the design has preparation activities (spec section 7).
 * Without any, the infiltration is under way from the start. The one home of the rule: the replay's opening phase
 * and Start run both read it.
 */
export const opensInPreparation = (design: Design): boolean => design.preparation.activities.length > 0;
