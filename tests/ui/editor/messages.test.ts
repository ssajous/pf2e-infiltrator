import { describe, expect, it } from 'vitest';
import { PARSER_CODES, REFUSAL_CODES, errorMessage, errorsByField } from '../../../src/ui/editor/models/messages';
import { impactModel } from '../../../src/ui/editor/models/impact';
import { words } from './helpers';

describe('errorMessage', () => {
    it('words every refusal of the editing rules and the parser codes it knows, filling in their data', () => {
        for (const code of [...REFUSAL_CODES, ...PARSER_CODES]) {
            expect(errorMessage({ code, data: {} }, words)).not.toMatch(/^Editor\./);
        }
        expect(errorMessage({ code: 'idTaken', data: { id: 'gate' } }, words)).toBe('The id gate is already in use.');
        expect(errorMessage({ code: 'too_small', data: { minimum: 1 } }, words)).toBe('Too small: at least 1.');
    });

    it('shows any other code as it is', () => {
        expect(errorMessage({ code: 'custom', data: {} }, words)).toBe('Not accepted (custom).');
    });
});

describe('errorsByField', () => {
    it('puts each reason at the field it names when the form has it, else at the field edited', () => {
        const errors = [
            { path: [], code: 'too_small', data: { minimum: 1 }, field: 'awareness.failAt' },
            { path: [], code: 'idTaken', data: { id: 'gate' }, field: 'obstacles.new.id' },
        ];
        const shown = (field: string) => field === 'awareness.failAt';
        expect(errorsByField(errors, 'obstacles', shown, words)).toEqual(
            new Map([
                ['awareness.failAt', ['Too small: at least 1.']],
                ['obstacles', ['The id gate is already in use.']],
            ]),
        );
    });
});

describe('impactModel', () => {
    it('says what each run would lose, or that it loses nothing', () => {
        const model = impactModel(
            [
                {
                    name: 'Night run',
                    impact: {
                        orphaned: [
                            { event: 'a', missing: { expected: ['obstacle'], id: 'gate' } },
                            { event: 'b', missing: { expected: ['obstacle'], id: 'gate' } },
                        ],
                        forgottenOptions: [{ event: 'c', element: 'door', option: 'pick' }],
                    },
                },
                { name: 'Day run', impact: { orphaned: [], forgottenOptions: [] } },
            ],
            words,
        );
        expect(model).toEqual({
            loses: true,
            runs: [
                {
                    name: 'Night run',
                    lines: [
                        'Events that would point at nothing: 2 (gate).',
                        'Results that would no longer know their check option: 1 (door: pick).',
                    ],
                },
                { name: 'Day run', lines: ['Nothing in its log names it.'] },
            ],
        });
    });
});
