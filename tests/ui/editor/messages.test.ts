import { describe, expect, it } from 'vitest';
import { REFUSAL_CODES } from '../../../src/rules/editing';
import {
    INVALID_CODES,
    errorMessage,
    errorsByField,
    withReasons,
    withoutTyping,
} from '../../../src/ui/editor/models/messages';
import { impactModel } from '../../../src/ui/editor/models/impact';
import { words } from './helpers';

describe('errorMessage', () => {
    it('words every refusal of the editing rules and the parser codes it knows, filling in their data', () => {
        for (const code of [...REFUSAL_CODES, ...INVALID_CODES]) {
            expect(errorMessage({ code, data: {} }, words)).not.toMatch(/^Editor\./);
        }
        expect(errorMessage({ code: 'idTaken', data: { id: 'gate' } }, words)).toBe('The id gate is already in use.');
        expect(errorMessage({ code: 'too_small', data: { minimum: 1 } }, words)).toBe('Too small: at least 1.');
        expect(errorMessage({ code: 'badNumber', data: {} }, words)).toBe('Not a number.');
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

describe('withoutTyping', () => {
    it('words a stale refusal of an edit that left nothing typed without pointing at a field', () => {
        const stale = { path: [], code: 'stale', data: { path: 'obstacles.gate' }, field: 'obstacles.gate' };
        const [error] = withoutTyping([stale]);
        expect(error.code).toBe('staleUntyped');
        expect(errorMessage(error, words)).not.toMatch(/still in the field|^Editor\./);
        expect(errorMessage(stale, words)).toMatch(/still in the field/);
    });
});

describe('withReasons', () => {
    it('adds the reasons of a refused click to those a refused commit left, field by field', () => {
        const shown = new Map([['obstacles.gate.name', ['typed reason']]]);
        const added = new Map([
            ['obstacles.gate.name', ['click reason']],
            ['obstacles', ['other']],
        ]);
        expect(withReasons(shown, added)).toEqual(
            new Map([
                ['obstacles.gate.name', ['typed reason', 'click reason']],
                ['obstacles', ['other']],
            ]),
        );
        expect(shown.get('obstacles.gate.name')).toEqual(['typed reason']);
    });
});

describe('impactModel', () => {
    it('says what each run would lose, now or once an undone event is redone, or that it loses nothing', () => {
        const model = impactModel(
            [
                {
                    name: 'Night run',
                    impact: {
                        orphaned: [
                            { event: 'a', missing: { expected: ['obstacle'], id: 'gate' } },
                            { event: 'b', missing: { expected: ['obstacle'], id: 'gate' } },
                        ],
                        orphanedIfRedone: [{ event: 'd', missing: { expected: ['flag'], id: 'barred' } }],
                        forgottenOptions: [{ event: 'c', element: 'door', option: 'pick' }],
                    },
                },
                { name: 'Day run', impact: { orphaned: [], orphanedIfRedone: [], forgottenOptions: [] } },
            ],
            words,
        );
        expect(model).toEqual({
            runs: [
                {
                    name: 'Night run',
                    lines: [
                        'Events that would point at nothing: 2 (gate).',
                        'Undone events that would point at nothing if redone: 1 (barred).',
                        'Results that would no longer know their check option: 1 (door: pick).',
                    ],
                },
                { name: 'Day run', lines: ['Nothing in its log names it.'] },
            ],
        });
    });
});
