import { describe, expect, it } from 'vitest';
import { actingPc } from '../../src/rules/acting';
import {
    adjustApEvent,
    complicationResolvedEvent,
    improvisedResultEvent,
    opportunityResultEvent,
    preparationResultEvent,
    resultEvent,
} from '../../src/rules/events';

const stamp = { id: 'e1', seq: 1, time: 1000, user: 'gm' };

describe('actingPc', () => {
    it.each([
        ['an obstacle result', resultEvent(stamp, { target: 'gate', degree: 'success', pc: 'pc1' })],
        [
            'a resolved complication',
            complicationResolvedEvent(stamp, { complication: 'alarm', degree: 'failure', pc: 'pc1' }),
        ],
        ['an opportunity result', opportunityResultEvent(stamp, { opportunity: 'tip', degree: 'success', pc: 'pc1' })],
        ['an improvised result', improvisedResultEvent(stamp, { check: 'chk1', degree: 'success', pc: 'pc1' })],
    ])('names the PC of %s', (_, event) => {
        expect(actingPc(event)).toBe('pc1');
    });

    it.each([
        ['an AP adjustment', adjustApEvent(stamp, 'visible', 1)],
        ['a preparation result', preparationResultEvent(stamp, { activity: 'scout', degree: 'success', pc: 'pc1' })],
        ['a result with no PC', resultEvent(stamp, { target: 'gate', degree: 'success' })],
    ])('names nobody for %s', (_, event) => {
        expect(actingPc(event)).toBeUndefined();
    });
});
