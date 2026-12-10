import { afterEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { reduce } from '../../../src/rules/reducer';
import type { Design } from '../../../src/rules/schema/design';
import { adjustAp, logOf, start } from '../../rules/reducer/helpers';
import { example, inputOf, party, run } from './helpers';
import { renderPart } from './render';

afterEach(() => vi.unstubAllGlobals());

/** The text of a rendered part, as the GM reads it: tags gone, entities as characters. */
const readable = (html: string) =>
    html
        .replace(/<[^>]+>/g, ' ')
        .replace(/&#x27;|&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ');

describe('the authored results the GM view draws', () => {
    it('lists a waiting complication results, by degree, with their tooltips', async () => {
        const html = await renderPart('right', inputOf(run(start('quiet-night'), adjustAp('visible', 4))));
        expect(readable(html)).toContain('The porter goes straight to the steward.');
        // A degree button's tooltip says the same as the list: the GM text, and the worded effects.
        expect(html).toMatch(
            /data-degree="failure" data-tooltip="The porter mentions it to the next person he meets\. [^"]*\+1/,
        );
    });

    it('lists a group-scored complication results', async () => {
        const html = await renderPart('right', inputOf(run(start('quiet-night'), adjustAp('visible', 10))));
        expect(readable(html)).toContain('The count is short and the search tightens.');
    });

    it('lists an automatic complication result, and tips its button with it', async () => {
        const html = await renderPart('right', inputOf(run(start('quiet-night'), adjustAp('visible', 7))));
        expect(readable(html)).toContain('Hiding is harder for a while.');
        expect(html).toMatch(
            /data-action="resolveComplication" data-complication="lamps-relit" data-tooltip="Hiding is harder/,
        );
    });

    it('lists an automatic opportunity result, and tips its button with it', async () => {
        const design: Design = {
            ...example,
            opportunities: example.opportunities.map((opportunity) =>
                opportunity.id === 'hide-the-evidence'
                    ? {
                          ...opportunity,
                          options: [],
                          results: {},
                          automaticResult: { gmText: 'Gone into the dark.', playerText: 'It is hidden.', effects: [] },
                      }
                    : opportunity,
            ),
        };
        const state = reduce(design, party, logOf(start('quiet-night')));
        const html = await renderPart('left', inputOf(state, { design }));
        expect(readable(html)).toContain('Gone into the dark.');
        expect(readable(html)).toContain('It is hidden.');
        expect(html).toMatch(/data-opportunity="hide-the-evidence" data-tooltip="Gone into the dark\./);
    });

    it('lists an obstacle own results and a preparation activity results', async () => {
        const left = await renderPart('left', inputOf(run(start('quiet-night'))));
        expect(readable(left)).toContain('The character arrives coughing');
        const preparing = await renderPart('preparation', inputOf(run()));
        expect(readable(preparing)).toContain('A scullery hand agrees to help.');
    });
});
