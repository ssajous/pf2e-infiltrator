import type { ScaledNumber } from './schema/common';

/** What a scaled number comes to for a party: `base`, plus `add` for each PC beyond `beyond`. */
export function resolveScaled(scaled: ScaledNumber, partySize: number): number {
    if (typeof scaled === 'number') return scaled;
    return scaled.base + scaled.add * Math.max(0, partySize - scaled.beyond);
}
