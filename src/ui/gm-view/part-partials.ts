/**
 * The partials each part of the GM view draws with, which Foundry must load with the part. A test follows every
 * partial the templates include, so a missing one fails there and not in Foundry.
 */
export const PART_PARTIALS = {
    strip: ['track', 'shown-cards'],
    left: ['objective', 'obstacle', 'options', 'degrees', 'opportunity', 'show'],
    right: ['attention', 'options', 'degrees', 'edge-points', 'log', 'show'],
    preparation: ['options', 'degrees', 'show', 'shown-cards'],
    estimate: [],
} as const;
