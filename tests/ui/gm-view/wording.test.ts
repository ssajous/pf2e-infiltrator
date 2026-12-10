import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { schemaErrorMessage } from '../../../src/foundry/schema-messages';
import { logLine, word } from '../../../src/ui/gm-view/wording';
import { stubLanguage } from '../language-stub';

describe('word', () => {
    beforeEach(stubLanguage);
    afterEach(() => vi.unstubAllGlobals());

    it('words a record from its line, with signed amounts and words for fixed values', () => {
        expect(word('Change', { kind: 'ap', details: { pool: 'visible', amount: 1 } })).toBe('+1 Visible AP');
        expect(word('Change', { kind: 'ap', details: { pool: 'hidden', amount: -2 } })).toBe('-2 Hidden AP');
        expect(word('Event', { kind: 'flagChange', details: { flag: 'The gate', value: true } })).toBe('The gate: on');
    });

    it('adds an optional field its line has no place for, and only then', () => {
        expect(
            word('Event', {
                kind: 'result',
                details: { target: 'The Gate', degree: 'success', option: 'Talk.', pc: 'Asha' },
            }),
        ).toBe('Success on The Gate (Talk.) for Asha');
        expect(word('Event', { kind: 'markPcDone', details: { pc: 'Asha', objective: 'In', marked: true } })).toBe(
            'Asha marked done on In: on',
        );
        expect(
            word('Event', { kind: 'complicationResolved', details: { complication: 'Porter', degree: 'failure' } }),
        ).toBe('Porter resolved (Failure)');
    });

    it('leaves out a change the event line already says, such as a grant', () => {
        const event = { kind: 'edgePointGrant', details: { edgePoint: 'Leaky Lantern', holder: 'Asha' } };
        const change = { kind: 'edgePointGranted', details: { edgePoint: 'Leaky Lantern' } };
        expect(logLine(event, [change])).toEqual({ text: 'Edge Point Leaky Lantern granted to Asha', changesText: '' });
    });

    it('says the degree a group-scored complication was judged to have', () => {
        expect(
            word('Change', { kind: 'complicationResolved', details: { complication: 'Roll Call', degree: 'failure' } }),
        ).toBe('Roll Call resolved (Failure)');
    });

    it('words a reveal by whom it reached: everyone, or the PC who holds the Edge Point', () => {
        const revealed = (to: string, extra: object = {}) =>
            word('Change', { kind: 'edgePointRevealed', details: { edgePoint: 'A Key', to, ...extra } });
        expect(revealed('everyone')).toBe('Edge Point A Key revealed to everyone');
        expect(revealed('holder', { pc: 'Borin Dev' })).toBe('Edge Point A Key revealed to Borin Dev');
        const reveal = { kind: 'edgePointReveal', details: { edgePoint: 'A Key', to: 'holder' } };
        const reached = { kind: 'edgePointRevealed', details: { edgePoint: 'A Key', to: 'holder', pc: 'Borin Dev' } };
        // One line: the change that names the PC stands in for the event's own.
        expect(logLine(reveal, [reached])).toEqual({ text: 'Edge Point A Key revealed to Borin Dev', changesText: '' });
    });
});

describe('logLine', () => {
    beforeEach(stubLanguage);
    afterEach(() => vi.unstubAllGlobals());

    it('words an event and what it changed, leaving out a change worded the same as its event', () => {
        expect(
            logLine({ kind: 'flagChange', details: { flag: 'The gate', value: true } }, [
                { kind: 'flag', details: { flag: 'The gate', value: true } },
                { kind: 'obstacleOvercome', details: { obstacle: 'The Gate' } },
            ]),
        ).toEqual({ text: 'The gate: on', changesText: 'The Gate overcome' });
    });
});

describe('schemaErrorMessage', () => {
    beforeEach(stubLanguage);
    afterEach(() => vi.unstubAllGlobals());

    it('gives the path and the code in a sentence', () => {
        expect(schemaErrorMessage({ path: ['awareness', 'failAt'], code: 'invalid_type', data: {} })).toBe(
            'The value at awareness.failAt is not valid (invalid_type)',
        );
        expect(schemaErrorMessage({ path: [], code: 'invalid_type', data: {} })).toBe(
            'The value at / is not valid (invalid_type)',
        );
    });
});
