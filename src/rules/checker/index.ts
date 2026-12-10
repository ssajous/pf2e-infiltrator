import type { Design } from '../schema/design';
import { duplicateIdWarnings } from './ids';
import { ipTargetWarnings, requiredObstacleWarnings } from './objectives';
import { openingGrantWarnings } from './opening';
import { dependsOnNamedOptionWarnings, optionCountWarnings, resolutionWarnings, untilSuccessWarnings } from './options';
import { fakeAsWarnings } from './preparation';
import { referenceWarnings } from './references';
import { thresholdWarnings } from './thresholds';
import type { DesignWarning } from './warnings';

export type { DesignWarning } from './warnings';

export interface CheckOptions {
    /**
     * The fewest PCs the design should work for. It decides what scaled numbers come to and how often an individual
     * obstacle counts toward an IP target. The default is a lone PC, the only size no design can rule out.
     */
    smallestParty?: number;
}

export const LONE_PC = 1;

/** Warnings about a design that parses but will not play as written. An empty list means nothing was found. */
export function checkDesign(design: Design, { smallestParty = LONE_PC }: CheckOptions = {}): DesignWarning[] {
    return [
        ...thresholdWarnings(design.awareness),
        ...duplicateIdWarnings(design),
        ...referenceWarnings(design),
        ...optionCountWarnings(design),
        ...resolutionWarnings(design),
        ...untilSuccessWarnings(design),
        ...fakeAsWarnings(design),
        ...openingGrantWarnings(design, smallestParty),
        ...ipTargetWarnings(design, smallestParty),
        ...requiredObstacleWarnings(design),
        ...dependsOnNamedOptionWarnings(design),
    ];
}
