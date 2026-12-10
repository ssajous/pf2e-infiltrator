import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Field, describeDesignFields, fieldKeys } from '../../../src/rules/editing';
import { FIELD_PARTIALS } from '../../../src/ui/editor/models/form';
import { systemListOf } from '../../../src/ui/editor/models/words';
import { language } from '../language-stub';

const words = language.PF2EInfiltrator;

const lookUp = (key: string): unknown =>
    key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], words);

const has = (key: string): boolean => typeof lookUp(key) === 'string';

/** A key the code builds others from, such as a section of the language file. */
const isSection = (key: string): boolean => typeof lookUp(key) === 'object';

/** Every key of a nested part of the language file, below the module's root key. */
function keysOf(node: unknown, prefix: string): string[] {
    if (typeof node === 'string') return [prefix];
    return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) => keysOf(value, `${prefix}.${key}`));
}

/** The choice keys of lists pf2e words itself, which the language file leaves out. */
function systemWorded(): Set<string> {
    const { root, definitions } = describeDesignFields();
    const keys = new Set<string>();
    const visit = (field: Field): void => {
        if (field.control === 'choice' && systemListOf(field.choices.map(({ value }) => value))) {
            for (const { label } of field.choices) keys.add(label);
        }
        if (field.control === 'list') visit(field.item);
        if (field.control === 'group') Object.values(field.fields).forEach(visit);
        if (field.control === 'byKey') visit(field.value);
        if (field.control === 'oneOf') field.alternatives.forEach(({ field: inner }) => visit(inner));
        if (field.control === 'kindSwitch') {
            Object.values(field.shared).forEach(visit);
            field.kinds.forEach(({ fields }) => Object.values(fields).forEach(visit));
        }
    };
    [root, ...Object.values(definitions)].forEach(visit);
    return keys;
}

const { required, optional } = fieldKeys(describeDesignFields());

describe('the words of the editor', () => {
    it('has a label for every field and words for every choice, kind and form, but those pf2e words', () => {
        const exempt = systemWorded();
        expect(exempt.size).toBe(19);
        expect(required.filter((key) => !exempt.has(key) && !has(key))).toEqual([]);
    });

    it('holds no field words the description does not use', () => {
        const fieldWords = keysOf(words.Editor, 'Editor').filter((key) => !key.startsWith('Editor.Ui.'));
        const used = new Set([...required, ...optional]);
        expect(fieldWords.filter((key) => !used.has(key))).toEqual([]);
    });

    it('has every word of its own that its code and templates name', () => {
        const source = new URL('../../../src/ui/editor/', import.meta.url);
        const files = [
            ...readdirSync(source, { recursive: true, encoding: 'utf8' })
                .filter((file) => file.endsWith('.ts'))
                .map((file) => readFileSync(new URL(file, source), 'utf8')),
            readFileSync(new URL('../../../src/foundry/design-edits.ts', import.meta.url), 'utf8'),
        ];
        const templates = new URL('../../../public/templates/editor/', import.meta.url);
        const markup = readdirSync(templates, { recursive: true, encoding: 'utf8' })
            .filter((file) => file.endsWith('.hbs'))
            .map((file) => readFileSync(new URL(file, templates), 'utf8'));
        const named = [
            ...files.flatMap((text) => [...text.matchAll(/\$\{UI\}\.([\w.]+)`/g)].map(([, key]) => `Editor.Ui.${key}`)),
            ...files.flatMap((text) => [...text.matchAll(/'(Editor\.Ui\.[\w.]+)'/g)].map(([, key]) => key)),
            ...markup.flatMap((text) =>
                [...text.matchAll(/PF2EInfiltrator\.(Editor\.Ui\.[\w.]+)"/g)].map(([, key]) => key),
            ),
        ];
        expect(named.length).toBeGreaterThan(10);
        expect(named.filter((key) => !has(key) && !isSection(key))).toEqual([]);
    });

    it('has a template for every widget a field can be drawn with', () => {
        const fields = new URL('../../../public/templates/editor/fields/', import.meta.url);
        const files = readdirSync(fields).map((file) => file.replace(/\.hbs$/, ''));
        expect(files.sort()).toEqual([...FIELD_PARTIALS].sort());
    });
});
