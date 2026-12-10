import { describe, expect, it } from 'vitest';
import { jumpBarModel } from '../../../src/ui/gm-view/models/jump-bar';

describe('jumpBarModel', () => {
    it('offers every section of the right column, with counts, and timers only while some run', () => {
        const calm = jumpBarModel({ attention: 0, timers: 0, edgePoints: 0, improvised: 0 });
        expect(calm.map(({ section, count }) => [section, count])).toEqual([
            ['gm-attention', 0],
            ['gm-edge-points', 0],
            ['gm-improvised', 0],
            ['gm-has-acted', undefined],
            ['gm-log', undefined],
        ]);
        const busy = jumpBarModel({ attention: 3, timers: 2, edgePoints: 1, improvised: 1 });
        expect(busy.find(({ section }) => section === 'gm-timers')?.count).toBe(2);
        expect(busy.find(({ section }) => section === 'gm-attention')?.count).toBe(3);
    });
});
