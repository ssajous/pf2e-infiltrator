import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { checkDesign } from '../../src/rules/checker';
import { migrateDesign } from '../../src/rules/migrations';
import { parseDesign } from '../../src/rules/schema/design';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const format = read('docs/format.md');
const language = JSON.parse(read('public/lang/en.json'));

describe('docs/format.md', () => {
    const [, example] = format.match(/```json\n([\s\S]*?)\n```/) ?? [];
    const journal = JSON.parse(example ?? 'null');

    it('opens with a minimal design that imports: one design page that fits the schema', () => {
        const pages = journal.pages.filter(({ type }: { type: string }) => type === 'pf2e-infiltrator.design');
        expect(pages).toHaveLength(1);
        const validate = new Ajv2020({ strict: false }).compile(JSON.parse(read('schemas/design.schema.json')));
        expect(validate(pages[0].system)).toBe(true);
    });

    it('whose design the checker finds nothing to warn about', () => {
        const parsed = parseDesign(migrateDesign(journal.pages[0].system));
        if (!parsed.ok) expect.fail(JSON.stringify(parsed.errors));
        expect(checkDesign(parsed.design)).toEqual([]);
    });

    it('explains every warning the design checker gives', () => {
        const codes = Object.keys(language.PF2EInfiltrator.Design.Warning);
        expect(codes.filter((code) => !new RegExp(`^\\| \`${code}\` +\\|`, 'm').test(format))).toEqual([]);
    });
});
