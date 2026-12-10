/**
 * The shapes the schema describes once, by the name under which the field description lists them
 * (`describeDesignFields().definitions`). A form that draws one of them its own way picks it by this name.
 */
export const DEFINITIONS = {
    checkOption: 'CheckOption',
    condition: 'Condition',
    dc: 'Dc',
    edgePoint: 'EdgePoint',
    effect: 'Effect',
    result: 'Result',
    scaledNumber: 'ScaledNumber',
} as const;
