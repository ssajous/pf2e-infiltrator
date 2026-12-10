import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { checkDesign } from '../../src/rules/checker';
import { migrateDesign } from '../../src/rules/migrations';
import { designJsonSchema, parseDesign } from '../../src/rules/schema/design';
import { reduce } from '../../src/rules/reducer';
import { logOf, partyOf, preparationResult } from '../rules/reducer/helpers';

const read = (path: string) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
const committed = read('schemas/design.schema.json');

// The example and the starter are journal exports whose one design page holds the design (spec section 12).
const designOf = (path: string) => read(path).pages[0].system;
const DESIGNS = { example: 'examples/example-infiltration.json', starter: 'designs/starter-design.json' };

describe('schemas/design.schema.json', () => {
    it('is the schema the rules publish now (run `npm run schema` after changing the design schema)', () => {
        expect(committed).toEqual(designJsonSchema());
    });

    it.each(Object.entries(DESIGNS))('accepts the %s design', (_name, path) => {
        const validate = new Ajv2020({ strict: false, allErrors: true }).compile(committed);
        const valid = validate(designOf(path));
        expect(validate.errors ?? []).toEqual([]);
        expect(valid).toBe(true);
    });

    it('rejects a design with a wrong type, as the import would', () => {
        const validate = new Ajv2020({ strict: false }).compile(committed);
        expect(validate({ ...designOf(DESIGNS.example), awareness: { failAt: 'ten' } })).toBe(false);
    });
});

describe('the starter design', () => {
    const parsed = parseDesign(migrateDesign(designOf(DESIGNS.starter)));

    it('parses, and the design checker finds nothing to warn about', () => {
        if (!parsed.ok) expect.fail(JSON.stringify(parsed.errors));
        expect(checkDesign(parsed.design)).toEqual([]);
    });

    it('says that its preparation results add hidden AP, as the rules apply them', () => {
        if (!parsed.ok) expect.fail();
        const apEffects = parsed.design.preparation.activities.flatMap(({ results }) =>
            Object.values(results).flatMap((result) => (result?.effects ?? []).filter(({ kind }) => kind === 'ap')),
        );
        expect(apEffects.length).toBe(3);
        expect(apEffects.every((effect) => effect.kind === 'ap' && effect.pool === 'hidden')).toBe(true);
        const state = reduce(
            parsed.design,
            partyOf(4, 1),
            logOf(preparationResult({ activity: 'bribe-contact', degree: 'failure', pc: 'pc1' })),
        );
        expect(state.ap).toMatchObject({ visible: 0, hidden: 1 });
    });

    it('holds the six GM Core preparation activities, linked to the compendium and not copied', () => {
        if (!parsed.ok) expect.fail();
        const { activities } = parsed.design.preparation;
        expect(activities.map(({ id }) => id)).toEqual([
            'gain-contact',
            'bribe-contact',
            'forge-documents',
            'gossip',
            'scout-location',
            'secure-disguises',
        ]);
        // The same entries the example links, which were looked up in the pf2e compendium.
        const exampleUuids = Object.fromEntries(
            designOf(DESIGNS.example).preparation.activities.map(({ id, uuid }: { id: string; uuid: string }) => [
                id,
                uuid,
            ]),
        );
        expect(activities.every(({ id, uuid }) => uuid !== undefined && uuid === exampleUuids[id])).toBe(true);
    });
});
