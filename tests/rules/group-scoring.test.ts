import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { groupDegree, successShare } from '../../src/rules/group-scoring';

describe('successShare', () => {
    it.each([
        [0, 4, 'none'],
        [1, 4, 'fewerThanHalf'],
        [2, 4, 'exactlyHalf'],
        [3, 4, 'moreThanHalf'],
        [4, 4, 'moreThanHalf'],
        [0, 5, 'none'],
        [2, 5, 'fewerThanHalf'],
        [3, 5, 'moreThanHalf'],
        [1, 2, 'exactlyHalf'],
        [1, 1, 'moreThanHalf'],
        [0, 1, 'none'],
        [0, 0, 'none'],
    ] as const)('puts %i successes among %i PCs in exactly one bucket: %s', (successes, rollers, share) => {
        expect(successShare(successes, rollers)).toBe(share);
    });
});

describe('groupDegree', () => {
    const specOrder = [
        { successes: 'moreThanHalf', degree: 'success' },
        { successes: 'exactlyHalf', degree: 'failure' },
        { successes: 'fewerThanHalf', degree: 'failure' },
        { successes: 'none', degree: 'criticalFailure' },
    ] as const;

    it('gives no successes their own degree even when the rule for fewer than half comes first', () => {
        expect(groupDegree([...specOrder], 0, 4)).toBe('criticalFailure');
        expect(groupDegree([...specOrder], 1, 4)).toBe('failure');
        expect(groupDegree([...specOrder], 3, 4)).toBe('success');
    });

    it('gives the same degree whatever order the rules are written in', () => {
        const reversed = [...specOrder].reverse();
        for (const successes of [0, 1, 2, 3, 4]) {
            expect(groupDegree(reversed, successes, 4)).toBe(groupDegree([...specOrder], successes, 4));
        }
    });

    it('gives nothing when no rule covers the share', () => {
        expect(groupDegree([{ successes: 'moreThanHalf', degree: 'success' }], 1, 4)).toBeUndefined();
    });

    it('is written in the order of the spec in the example design', () => {
        const journal = JSON.parse(
            readFileSync(new URL('../../examples/example-infiltration.json', import.meta.url), 'utf8'),
        );
        const rollCall = journal.pages[0].system.complications.find((c: { id: string }) => c.id === 'roll-call');
        expect(rollCall.rollers.rules.map((rule: { successes: string }) => rule.successes)).toEqual([
            'moreThanHalf',
            'exactlyHalf',
            'fewerThanHalf',
            'none',
        ]);
    });
});
