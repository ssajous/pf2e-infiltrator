import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MODULE_ID } from '../src/constants';

const readJson = (path: string) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const manifest = readJson('public/module.json');

describe('module.json', () => {
    it('uses the module id', () => {
        expect(manifest.id).toBe(MODULE_ID);
    });

    it('manifest points at the bundle Vite writes', () => {
        expect(manifest.esmodules).toEqual([`${MODULE_ID}.js`]);
        expect(manifest.styles).toEqual([`styles/${MODULE_ID}.css`]);
    });

    it('manifest targets Foundry v14 and pf2e 8', () => {
        expect(manifest.compatibility.minimum).toBe('14');
        expect(manifest.compatibility.maximum).toBe('14');
        const pf2e = manifest.relationships.systems.find((s: { id: string }) => s.id === 'pf2e');
        expect(pf2e.compatibility.minimum).toBe('8.0.0');
    });

    it('declares English and hot reload', () => {
        expect(manifest.languages).toEqual([{ lang: 'en', name: 'English', path: 'lang/en.json' }]);
        expect(manifest.flags.hotReload.extensions).toEqual(['css', 'hbs', 'json']);
        expect(manifest.flags.hotReload.paths).toEqual(['styles', 'templates', 'lang']);
    });

    it('has a title string in the language file', () => {
        expect(readJson('public/lang/en.json').PF2EInfiltrator.Title).toBe('PF2e Infiltrator');
    });
});
