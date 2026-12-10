import type { ElementKind } from '../elements';

/** The data each warning carries for its message. The Foundry layer words the message from the code and this data. */
interface WarningData {
    /** The first threshold starts above 0, so the run begins in no band. */
    thresholdsStartAboveZero: { from: number };
    /** A threshold starts at or below the one before it. */
    thresholdOutOfOrder: { from: number; previous: string; previousFrom: number };
    bandWithoutThreshold: Record<string, never>;
    /** The DC increase is lower than at the threshold before. */
    dcIncreaseDrops: { dcIncrease: number; previous: number };
    /** The infiltration fails at or below the last threshold, which can then never be reached. */
    failAtNotAboveLastThreshold: { failAt: number; from: number };
    /** `elementId` is the id that several elements share. */
    duplicateId: { count: number };
    duplicateOptionId: { option: string; count: number };
    /** `id` names no element of any `expected` kind. */
    unknownReference: { expected: readonly ElementKind[]; id: string };
    /** The element exists but has no such option. */
    unknownOption: { element: string; option: string };
    obstacleOptionCount: { count: number; minimum: number; maximum: number };
    /** A complication or opportunity has check options and an automatic result, which then never applies. */
    automaticResultWithCheck: { options: number };
    /** A complication or opportunity has neither check options nor an automatic result, so nothing resolves it. */
    noCheckOrAutomaticResult: Record<string, never>;
    /** The element grants the Edge Point named `edgePoint` when a run opens, where no event can record it. */
    grantAtOpening: { edgePoint: string };
    /** The activity's result for `degree` is faked as `fakeAs`, a degree it has no result for. */
    fakeAsWithoutResult: { degree: string; fakeAs: string };
    /** An opportunity repeats until it succeeds but has no check, so it can never succeed and never runs out. */
    untilSuccessWithoutCheck: Record<string, never>;
    /** An obstacle the objective requires can close. Once it has, the objective can only be completed by hand. */
    requiredObstacleCanClose: { obstacle: string };
    /** The obstacles of the objective offer less IP than its target, for a party of `partySize`. */
    ipTargetUnreachable: { target: number; available: number; partySize: number };
    /**
     * A condition of the element waits for a success on a named option, or a trigger of it for a critical failure on
     * one, which the run only knows about when the result named its option. `element` and `option` are that option.
     */
    dependsOnNamedOption: { element: string; option: string };
}

type WarningCode = keyof WarningData;

/** Something in a design that parses but will not play as written. `elementId` is the element to look at. */
export type DesignWarning = {
    [Code in WarningCode]: { code: Code; elementId: string; data: WarningData[Code] };
}[WarningCode];

export function warning<Code extends WarningCode>(
    code: Code,
    elementId: string,
    data: WarningData[Code],
): DesignWarning {
    return { code, elementId, data } as DesignWarning;
}
