import { describe, expect, it } from 'vitest';
import { example, run } from '../../ui/gm-view/helpers';
import { reduce } from '../../../src/rules/reducer';
import {
    adjustAp,
    complicationResolved,
    flagChange,
    logOf,
    opportunityResult,
    partyOf,
    preparationResult,
    result,
    start,
    undo,
} from './helpers';

const last = (state: ReturnType<typeof run>) => state.log.at(-1);

describe('what stood against a result when it was recorded', () => {
    it('marks a result on a locked or a closed obstacle, and applies it all the same', () => {
        const locked = run(start('quiet-night'), result('counting-floor', 'success'));
        expect(last(locked)?.recordedWhile).toBe('locked');
        expect(locked.obstacles['counting-floor'].ip).toBeGreaterThan(0);
        const closed = run(start('quiet-night'), adjustAp('visible', 10), result('night-clerks', 'success'));
        expect(last(closed)?.recordedWhile).toBe('closed');
        const open = run(start('quiet-night'), result('wharf-door', 'success', { pc: 'pc1' }));
        expect(last(open)).not.toHaveProperty('recordedWhile');
    });

    it('marks a result once the event that unlocked its obstacle is undone', () => {
        const log = logOf(
            start('quiet-night'),
            flagChange('password-known', true),
            result('counting-floor', 'success'),
        );
        expect(reduce(example, partyOf(), log).log.at(-1)).not.toHaveProperty('recordedWhile');
        expect(reduce(example, partyOf(), undo(log, 'e2')).log.at(-1)?.recordedWhile).toBe('locked');
    });

    it('marks a result on an opportunity that was no longer available', () => {
        const twice = run(
            start('quiet-night'),
            opportunityResult({ opportunity: 'last-gasp-distraction', degree: 'failure' }),
            opportunityResult({ opportunity: 'last-gasp-distraction', degree: 'success' }),
        );
        expect(twice.log.slice(-2).map(({ recordedWhile }) => recordedWhile)).toEqual([undefined, 'unavailable']);
    });

    it('marks a preparation result with unmet requirements, or past a limit', () => {
        const unmet = run(preparationResult({ activity: 'bribe-contact', degree: 'success', pc: 'pc1' }));
        expect(last(unmet)?.recordedWhile).toBe('requirementsUnmet');
        const again = run(
            preparationResult({ activity: 'gossip', degree: 'success', pc: 'pc1' }),
            preparationResult({ activity: 'scout-location', degree: 'success', pc: 'pc1' }),
        );
        expect(again.log.map(({ recordedWhile }) => recordedWhile)).toEqual([undefined, 'overLimit']);
    });

    it('marks a resolution of a complication that was not waiting, as when its trigger was undone', () => {
        const unasked = run(
            start('quiet-night'),
            complicationResolved({ complication: 'curious-porter', degree: 'success', pc: 'pc1' }),
        );
        expect(last(unasked)?.recordedWhile).toBe('notWaiting');
        const waiting = run(
            start('quiet-night'),
            adjustAp('visible', 4),
            complicationResolved({ complication: 'curious-porter', degree: 'success', pc: 'pc1' }),
        );
        expect(last(waiting)).not.toHaveProperty('recordedWhile');
    });

    it('reads the run as it was before the event, not after', () => {
        // The success that uses up the PC's one attempt is not itself past the limit.
        const once = run(preparationResult({ activity: 'gossip', degree: 'success', pc: 'pc1' }));
        expect(last(once)).not.toHaveProperty('recordedWhile');
        expect(example.preparation.limits.perPc).toBe(1);
    });
});
