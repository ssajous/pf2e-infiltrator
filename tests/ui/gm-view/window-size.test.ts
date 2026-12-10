import { describe, expect, it } from 'vitest';
import { gmViewSize } from '../../../src/ui/gm-view/window-size';

describe('gmViewSize', () => {
    it('takes most of a 1440 by 900 window', () => {
        expect(gmViewSize({ width: 1440, height: 900 })).toEqual({ width: 1354, height: 828 });
    });

    it('stays within sensible bounds, and never larger than the window', () => {
        expect(gmViewSize({ width: 3840, height: 2160 })).toEqual({ width: 1800, height: 1300 });
        expect(gmViewSize({ width: 1024, height: 600 })).toEqual({ width: 1000, height: 600 });
        expect(gmViewSize({ width: 800, height: 500 })).toEqual({ width: 800, height: 500 });
    });
});
