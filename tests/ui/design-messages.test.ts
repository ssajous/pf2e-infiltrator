import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesignWarning } from '../../src/rules/checker';
import { warningMessage } from '../../src/ui/design-messages';

const language = JSON.parse(readFileSync(new URL('../../public/lang/en.json', import.meta.url), 'utf8'));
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
};

describe('design check messages', () => {
    beforeEach(() => {
        // Foundry's format fills `{key}` from the data, as `client/helpers/localization.mjs` does.
        vi.stubGlobal('game', {
            i18n: {
                format: (key: string, data: Record<string, string>) =>
                    key
                        .split('.')
                        .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], language)
                        ?.toString()
                        .replace(/{(\w+)}/g, (_match: string, name: string) => data[name] ?? `{${name}}`),
            },
        });
    });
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
