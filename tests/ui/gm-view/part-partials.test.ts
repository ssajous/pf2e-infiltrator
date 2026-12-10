import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PART_PARTIALS } from '../../../src/ui/gm-view/part-partials';

const folder = new URL('../../../public/templates/gm-view/', import.meta.url);
const PARTIAL = /\{\{>\s*"modules\/pf2e-infiltrator\/templates\/gm-view\/([\w-]+)\.hbs"/g;

/** Every GM view partial a template includes, followed through the partials it includes in turn. */
function partialsOf(name: string, seen = new Set<string>()): Set<string> {
    for (const [, partial] of readFileSync(new URL(`${name}.hbs`, folder), 'utf8').matchAll(PARTIAL)) {
        if (seen.has(partial)) continue;
        seen.add(partial);
        partialsOf(partial, seen);
    }
    return seen;
}

describe('the partials of each GM view part', () => {
    it('lists every partial its template includes, so Foundry loads it', () => {
        for (const [part, listed] of Object.entries(PART_PARTIALS)) {
            const missing = [...partialsOf(part)].filter((partial) => !(listed as readonly string[]).includes(partial));
            expect({ part, missing }).toEqual({ part, missing: [] });
        }
    });
});
