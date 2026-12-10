import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesignWarning } from '../../src/rules/checker';
import { warningMessage } from '../../src/ui/design-messages';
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
