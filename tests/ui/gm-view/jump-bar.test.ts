import { describe, expect, it } from 'vitest';
import { jumpBarModel } from '../../../src/ui/gm-view/models/jump-bar';
import { adjustAp, start } from '../../rules/reducer/helpers';
import { inputOf, run } from './helpers';

describe('jumpBarModel', () => {
    it('offers every section of the right column, with counts, and timers only while some run', () => {
        expect(jumpBarModel(inputOf(run(start('quiet-night')))).map(({ section, count }) => [section, count])).toEqual([
            ['gm-attention', 0],
            ['gm-edge-points', 0],
            ['gm-has-acted', undefined],
            ['gm-log', undefined],
        ]);
        const roused = jumpBarModel(inputOf(run(start('quiet-night'), adjustAp('visible', 10))));
        expect(roused.find(({ section }) => section === 'gm-timers')?.count).toBe(2);
        expect(roused.find(({ section }) => section === 'gm-attention')?.count).toBeGreaterThan(0);
    });
});
