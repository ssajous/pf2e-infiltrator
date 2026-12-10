// How big the GM view opens: most of the browser window, within bounds that keep both columns readable on a small
// screen and the lines short enough on a large one.

export interface Size {
    width: number;
    height: number;
}

/** The share of the window the GM view takes. */
const SHARE = { width: 0.94, height: 0.92 };
const SMALLEST: Size = { width: 1000, height: 640 };
const LARGEST: Size = { width: 1800, height: 1300 };

const clamp = (value: number, low: number, high: number) => Math.round(Math.min(high, Math.max(low, value)));

/** The GM view's size for a browser window of this size; never wider or taller than the window itself. */
export function gmViewSize(viewport: Size): Size {
    return {
        width: Math.min(viewport.width, clamp(viewport.width * SHARE.width, SMALLEST.width, LARGEST.width)),
        height: Math.min(viewport.height, clamp(viewport.height * SHARE.height, SMALLEST.height, LARGEST.height)),
    };
}
