import { describe, expect, it } from 'vitest';
import { outlineOf } from '../../../src/rules/editing';
import { elementLabel, elementLabels } from '../../../src/ui/editor/models/names';
import { example, words } from './helpers';

describe('elementLabel', () => {
    it('calls an element with a name by its name', () => {
        expect(elementLabel({ id: 'gate', name: 'The Gate', owner: 'obstacle' }, words)).toBe('The Gate');
    });

    it('words a threshold from its band and where it starts', () => {
        const threshold = {
            id: 'uneasy-1',
            name: 'uneasy-1',
            owner: 'threshold' as const,
            unnamed: { within: 'Uneasy', mark: 4 },
        };
        expect(elementLabel(threshold, words)).toBe('Uneasy, from 4 AP');
    });

    it('words an extra day, and anything else by what it sits in and its id', () => {
        expect(elementLabel({ id: 'extra-day', name: 'extra-day', owner: 'extraDay', unnamed: {} }, words)).toBe(
            'Extra day extra-day',
        );
        expect(
            elementLabel({ id: 'option-2', name: 'option-2', owner: 'option', unnamed: { within: 'The Gate' } }, words),
        ).toBe('The Gate: option-2');
        expect(elementLabel({ id: 'odd', name: 'odd', owner: 'option', unnamed: {} }, words)).toBe('odd');
    });
});

describe('elementLabels', () => {
    it('calls every element of a design as the navigation does, thresholds included', () => {
        const labels = elementLabels(outlineOf(example), words);
        expect(labels.get('uneasy-1')).toBe('Uneasy, from 4 AP');
        expect(labels.get('wharf-door')).toBe('The Wharf Door');
    });
});
