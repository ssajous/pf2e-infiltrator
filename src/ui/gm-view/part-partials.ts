/**
 * The partials each part of the GM view draws with, which Foundry must load with the part. A test follows every
 * partial the templates include, so a missing one fails there and not in Foundry.
 */
export const PART_PARTIALS = {
    strip: ['outcome-banners', 'round-clock', 'ap-pools', 'jump-button', 'reasons', 'shown-cards', 'track'],
    command: ['outcome-banners', 'ap-pools', 'round-clock', 'jump-button', 'reasons'],
    left: ['objective', 'obstacle', 'options', 'degrees', 'opportunity', 'show', 'results'],
    right: ['attention', 'options', 'degrees', 'edge-points', 'improvised', 'log', 'show', 'results'],
    preparation: ['options', 'degrees', 'show', 'shown-cards', 'results'],
    estimate: [],
} as const;
