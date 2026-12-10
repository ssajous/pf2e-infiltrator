import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PICKERS, isPicker } from '../../../src/ui/gm-view/pickers';

const folder = new URL('../../../public/templates/gm-view/', import.meta.url);
const selects = readdirSync(folder)
    .filter((file) => file.endsWith('.hbs'))
    .flatMap((file) =>
        [...readFileSync(new URL(file, folder), 'utf8').matchAll(/<select\b[^>]*\bdata-choice="([^"]+)"[^>]*>/g)].map(
            ([tag, choice]) => ({ file, tag, choice }),
        ),
    );

describe('the pickers the GM view templates draw', () => {
    it('are each one the window handles', () => {
        expect(selects.filter(({ choice }) => !isPicker(choice))).toEqual([]);
    });

    it('name what they pick for with data-key, where the handler reads it', () => {
        const missing = selects.filter(
            ({ choice, tag }) => isPicker(choice) && PICKERS[choice].keyed && !/\bdata-key="/.test(tag),
        );
        expect(missing).toEqual([]);
    });

    it('cover every picker the window handles', () => {
        expect([...new Set(selects.map(({ choice }) => choice))].sort()).toEqual(Object.keys(PICKERS).sort());
    });
});
