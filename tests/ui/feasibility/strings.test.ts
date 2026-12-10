import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { feasibilityPanelModel } from '../../../src/ui/feasibility/model';
import { example } from '../gm-view/helpers';

const language = JSON.parse(readFileSync(new URL('../../../public/lang/en.json', import.meta.url), 'utf8'));
const strings = language.PF2EInfiltrator.Feasibility;
const template = readFileSync(new URL('../../../public/templates/feasibility/panel.hbs', import.meta.url), 'utf8');

describe('the feasibility panel strings', () => {
    const panel = feasibilityPanelModel(example, { partySize: 4, level: 1, edgePoints: 1, startOption: '' }, true);

    it('word every own rule, everything not modelled, and every AP source the estimate gives', () => {
        expect(panel.ownRules.filter((key) => typeof strings.OwnRule[key] !== 'string')).toEqual([]);
        expect(panel.notModelled.filter((key) => typeof strings.NotModelled[key] !== 'string')).toEqual([]);
        expect(panel.ap.filter(({ source }) => typeof strings.Ap[source] !== 'string')).toEqual([]);
    });

    it('have every key the template names', () => {
        // A key ending in a dot is the start of a concatenated key, which the test above covers.
        const named = [...template.matchAll(/"PF2EInfiltrator\.Feasibility\.([A-Za-z.]+)"/g)]
            .map(([, key]) => key)
            .filter((key) => !key.endsWith('.'));
        const missing = named.filter(
            (key) => typeof key.split('.').reduce((at, part) => at?.[part], strings) !== 'string',
        );
        expect(missing).toEqual([]);
    });
});
