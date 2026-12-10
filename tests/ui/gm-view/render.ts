// Renders the GM view's parts with Handlebars as Foundry does, from the real part contexts and templates, so a test
// can read what the GM sees: a misplaced include or a field the template never reads shows up here and not only in
// Foundry. Handlebars is Foundry's own version (4.7.10); the helpers are the few of Foundry's the templates use.
import { readFileSync, readdirSync } from 'node:fs';
import Handlebars from 'handlebars';
import { vi } from 'vitest';
import type { GmViewInput } from '../../../src/ui/gm-view/models/input';
import { language } from '../language-stub';

const TEMPLATES = new URL('../../../public/templates/gm-view/', import.meta.url);
const PARTIAL_ROOT = 'modules/pf2e-infiltrator/templates/gm-view/';

const lookUp = (key: string): string | undefined => {
    const found = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], language);
    return typeof found === 'string' ? found : undefined;
};

/** `client/applications/handlebars.mjs`: localize, and format when the helper is given words. */
function localize(key: string, options: Handlebars.HelperOptions): string {
    const text = lookUp(key) ?? key;
    const words = options?.hash ?? {};
    return text.replace(/{(\w+)}/g, (match, name: string) => (name in words ? String(words[name]) : match));
}

function gmViewHandlebars(): typeof Handlebars {
    const handlebars = Handlebars.create();
    handlebars.registerHelper({
        localize,
        concat: (...values: unknown[]) => values.slice(0, -1).join(''),
        ifThen: (test: unknown, yes: unknown, no: unknown) => (test ? yes : no),
        eq: (first: unknown, second: unknown) => first === second,
        ne: (first: unknown, second: unknown) => first !== second,
        checked: (value: unknown) => (value ? 'checked' : ''),
    });
    for (const file of readdirSync(TEMPLATES))
        handlebars.registerPartial(`${PARTIAL_ROOT}${file}`, readFileSync(new URL(file, TEMPLATES), 'utf8'));
    return handlebars;
}

/** Just enough of Foundry and pf2e for the part contexts: words, labels and enriched text. */
function stubFoundry(): void {
    vi.stubGlobal('game', {
        i18n: {
            localize: (key: string) => lookUp(key) ?? key,
            format: (key: string, data: Record<string, unknown>) =>
                (lookUp(key) ?? key).replace(/{(\w+)}/g, (match, name: string) =>
                    name in data ? String(data[name]) : match,
                ),
            has: (key: string) => lookUp(key) !== undefined,
        },
        pf2e: { actions: new Map() },
    });
    vi.stubGlobal('CONFIG', { PF2E: { skills: {}, saves: {} } });
    vi.stubGlobal('foundry', {
        applications: { ux: { TextEditor: { implementation: { enrichHTML: async (html: string) => html } } } },
    });
}

export type PartId = 'strip' | 'command' | 'layout' | 'list' | 'focus' | 'left' | 'right' | 'preparation' | 'estimate';

/** A part of the GM view, rendered for this input, as HTML. Call `vi.unstubAllGlobals()` after. */
export async function renderPart(part: PartId, input: GmViewInput): Promise<string> {
    stubFoundry();
    const { PART_CONTEXTS } = await import('../../../src/ui/gm-view/parts');
    const context = { ...(await PART_CONTEXTS[part](input)), tab: { cssClass: 'active' } };
    const template = readFileSync(new URL(`${part}.hbs`, TEMPLATES), 'utf8');
    return gmViewHandlebars().compile(template)(context);
}
