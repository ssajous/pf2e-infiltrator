import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MODULE_ID } from '../src/constants';
import viteConfig from '../vite.config';

const repoUrl = (path: string): URL => new URL(`../${path}`, import.meta.url);
const readJson = (path: string) => JSON.parse(readFileSync(repoUrl(path), 'utf8'));
const manifest = readJson('public/module.json');

function bundleFileName(): string {
    const lib = viteConfig.build?.lib;
    if (!lib || typeof lib.fileName !== 'function') {
        throw new Error('vite.config.ts must set build.lib.fileName as a function');
    }
    return lib.fileName('es', 'module');
}

describe('module.json', () => {
    it('uses the module id', () => {
        expect(manifest.id).toBe(MODULE_ID);
    });

    it('manifest points at the bundle Vite writes', () => {
        expect(manifest.esmodules).toEqual([bundleFileName()]);
        expect(manifest.styles).toEqual([`styles/${MODULE_ID}.css`]);
    });

    it('names only static files that exist in public/', () => {
        const staticFiles = [
            ...manifest.styles,
            ...manifest.languages.map((language: { path: string }) => language.path),
        ];
        const missing = staticFiles.filter((path) => !existsSync(repoUrl(`public/${path}`)));
        expect(missing).toEqual([]);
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
