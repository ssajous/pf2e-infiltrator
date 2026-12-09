import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MODULE_ID } from '../src/constants';

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const readJson = (path: string) => JSON.parse(read(path));

describe('project', () => {
    it('.nvmrc and engines agree on the Node major', () => {
        const nvmrc = read('.nvmrc').trim();
        expect(nvmrc).toBe('22');
        expect(readJson('package.json').engines.node).toBe(`>=${nvmrc}`);
    });

    it('has every script AGENTS.md requires', () => {
        const scripts = Object.keys(readJson('package.json').scripts);
        expect(scripts).toEqual(
            expect.arrayContaining(['build', 'dev', 'typecheck', 'lint', 'format', 'format:check', 'test']),
        );
    });

    it('uses the module id everywhere', () => {
        expect(MODULE_ID).toBe('pf2e-infiltrator');
        expect(readJson('package.json').name).toBe(MODULE_ID);
    });
});
