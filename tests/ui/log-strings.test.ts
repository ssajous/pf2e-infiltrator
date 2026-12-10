import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { eventSchema } from '../../src/rules/schema/events';

const language = JSON.parse(readFileSync(new URL('../../public/lang/en.json', import.meta.url), 'utf8'));

describe('the GM view log', () => {
    it('has a line in the language file for every kind of event', () => {
        const kinds: string[] = eventSchema.options.map((option) => option.shape.kind.value);
        const worded = Object.keys(language.PF2EInfiltrator.GmView.Log.Event);
        expect(kinds.filter((kind) => !worded.includes(kind))).toEqual([]);
        expect(worded.filter((kind) => !kinds.includes(kind))).toEqual([]);
    });
});
