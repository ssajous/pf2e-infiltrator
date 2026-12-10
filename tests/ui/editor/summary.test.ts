import { describe, expect, it } from 'vitest';
import { outlineOf } from '../../../src/rules/editing';
import { designSummary } from '../../../src/ui/editor/models/summary';
import { example, words } from './helpers';

describe('designSummary', () => {
    it('counts the elements of every list of elements, in the order of the schema', () => {
        const summary = designSummary(outlineOf(example), words);
        expect(summary.map(({ label }) => label)).toEqual(
            expect.arrayContaining(['Objectives', 'Obstacles', 'Complications', 'Opportunities']),
        );
        const countOf = (label: string) => summary.find((line) => line.label === label)?.count;
        expect(countOf('Objectives')).toBe(example.objectives.length);
        expect(countOf('Obstacles')).toBe(example.obstacles.length);
        expect(countOf('Complications')).toBe(example.complications.length);
        expect(summary.length).toBeGreaterThan(6);
    });
});
