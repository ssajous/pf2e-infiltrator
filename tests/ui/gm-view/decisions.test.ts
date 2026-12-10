import { describe, expect, it } from 'vitest';
import { takesResultsLikeObstacle } from '../../../src/rules/complication-rollers';
import { clampedSuccesses, followUpFor, pcForObstacle } from '../../../src/ui/gm-view/actions/decisions';
import { example, party } from './helpers';

describe('whom a result, an IP change or an owed effect is for', () => {
    it('is nobody in particular on a group obstacle, and the picked PC on an individual one', () => {
        expect(pcForObstacle(example, party.members, new Map(), 'cellar-grate')).toEqual({ ok: true });
        expect(pcForObstacle(example, party.members, new Map(), 'wharf-door')).toEqual({ ok: false });
        expect(pcForObstacle(example, party.members, new Map([['wharf-door', 'pc2']]), 'wharf-door')).toEqual({
            ok: true,
            pc: 'pc2',
        });
        // A complication worked like an obstacle is not an obstacle: nobody needs picking.
        expect(pcForObstacle(example, party.members, new Map(), 'curious-porter')).toEqual({ ok: true });
    });
});

describe('a spent Edge Point follow-up', () => {
    const takes = (id: string) => {
        const complication = example.complications.find((candidate) => candidate.id === id);
        return complication && takesResultsLikeObstacle(complication);
    };

    it('resolves a complication without IP, and gives a result to an obstacle or a complication with IP', () => {
        expect(followUpFor(takes, 'complication:curious-porter:pc1', 'success')).toEqual({
            kind: 'resolution',
            complication: 'curious-porter',
            degree: 'success',
            pc: 'pc1',
        });
        expect(followUpFor(takes, 'obstacle:wharf-door:', 'success')).toEqual({
            kind: 'result',
            target: 'wharf-door',
            degree: 'success',
        });
        const withIp = example.complications.find((complication) => complication.ip !== undefined);
        if (withIp) expect(followUpFor(takes, `complication:${withIp.id}:`, 'success').kind).toBe('result');
    });
});

describe('the successes a group resolution counts', () => {
    it('are what was picked, none when nothing was, and never more than the rollers', () => {
        expect(clampedSuccesses(2, 4)).toBe(2);
        expect(clampedSuccesses(undefined, 4)).toBe(0);
        expect(clampedSuccesses(6, 4)).toBe(4);
    });
});
