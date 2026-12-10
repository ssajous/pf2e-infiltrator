import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesignWarning } from '../../src/rules/checker';
import { namedWarningMessages, warningMessage } from '../../src/ui/design-messages';
import { example } from './gm-view/helpers';
import { language, stubLanguage } from './language-stub';

const lines: Record<string, string> = language.PF2EInfiltrator.Design.Warning;

/** Every warning code. Typed so that a code the checker adds fails to compile here until it is listed. */
const CODES: Record<DesignWarning['code'], true> = {
    thresholdsStartAboveZero: true,
    thresholdOutOfOrder: true,
    bandWithoutThreshold: true,
    dcIncreaseDrops: true,
    failAtNotAboveLastThreshold: true,
    duplicateId: true,
    duplicateOptionId: true,
    unknownReference: true,
    unknownOption: true,
    obstacleOptionCount: true,
    automaticResultWithCheck: true,
    noCheckOrAutomaticResult: true,
    requiredObstacleCanClose: true,
    ipTargetUnreachable: true,
    dependsOnNamedOption: true,
    untilSuccessWithoutCheck: true,
    fakeAsWithoutResult: true,
    grantAtOpening: true,
};

describe('design check messages', () => {
    beforeEach(stubLanguage);
    afterEach(() => vi.unstubAllGlobals());

    it('has a line in the language file for every warning code, and for nothing else', () => {
        expect(Object.keys(lines).sort()).toEqual(Object.keys(CODES).sort());
    });

    it('names both the element to look at and the element whose option it is', () => {
        const unknownOption: DesignWarning = {
            code: 'unknownOption',
            elementId: 'side-door',
            data: { element: 'front-door', option: 'pick' },
        };
        expect(warningMessage(unknownOption)).toBe('side-door: pick is not an option of front-door.');
        const named: DesignWarning = {
            code: 'dependsOnNamedOption',
            elementId: 'vault',
            data: { element: 'lock', option: 'pick' },
        };
        expect(warningMessage(named)).toMatch(/^vault: waits for a success on option pick of lock,/);
    });

    it('fills every placeholder of a warning from its data', () => {
        const message = warningMessage({
            code: 'ipTargetUnreachable',
            elementId: 'ledger',
            data: { target: 6, available: 4, partySize: 1 },
        });
        expect(message).toBe('ledger: needs 6 IP, but its obstacles offer 4 for a party of 1.');
    });
});

describe('design warnings in words', () => {
    beforeEach(() => {
        stubLanguage();
        const game = (globalThis as unknown as { game: { i18n: Record<string, unknown> } }).game;
        const has = (key: string) =>
            typeof key
                .split('.')
                .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], language) === 'string';
        vi.stubGlobal('game', { ...game, i18n: { ...game.i18n, has } });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('call an element by its name, and a threshold by its band and the AP it starts at, never by its id', () => {
        const [threshold, previous] = namedWarningMessages(example, [
            {
                code: 'thresholdOutOfOrder',
                elementId: 'uneasy-2',
                data: { from: 7, previous: 'uneasy-1', previousFrom: 4 },
            },
            { code: 'bandWithoutThreshold', elementId: 'roused', data: {} },
        ] as never);
        expect(threshold).toBe('Uneasy, from 7 AP: starts at 7, at or below Uneasy, from 4 AP (4).');
        expect(previous).toBe('Roused: the band has no threshold.');
    });
});
