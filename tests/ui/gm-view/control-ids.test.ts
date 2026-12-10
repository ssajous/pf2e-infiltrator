import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { controlId } from '../../../src/ui/gm-view/control-ids';

describe('a control id', () => {
    it('names the window, the action and what it acts on, and stays when the control is drawn in a new state', () => {
        const on = controlId('gm', { action: 'toggleHasActed', pc: 'pc1', acted: 'true', tooltip: 'x' });
        const off = controlId('gm', { action: 'toggleHasActed', pc: 'pc1', acted: 'false' });
        expect(on).toBe('gm-toggleHasActed-pc_pc1');
        expect(off).toBe(on);
        expect(controlId('gm', { action: 'adjustIp', obstacle: 'a', amount: '-1' })).not.toBe(
            controlId('gm', { action: 'adjustIp', obstacle: 'a', amount: '1' }),
        );
        expect(controlId('gm', { pc: 'pc1' })).toBeUndefined();
    });
});

describe('the GM view buttons and their handlers', () => {
    const folder = new URL('../../../public/templates/gm-view/', import.meta.url);
    const templates = readdirSync(folder).map((file) => readFileSync(new URL(file, folder), 'utf8'));
    const used = new Set(
        // A button's action is named on it, or passed to a partial that draws it (`action="result"` to degrees.hbs).
        templates.flatMap((text) => [...text.matchAll(/(?:data-action|\saction)="([A-Za-z]+)"/g)].map(([, a]) => a)),
    );

    it('have a handler for every data-action a template names, and a button for every handler', async () => {
        // The handlers' modules touch Foundry's classes when loaded: just enough of them to load.
        class Base {}
        vi.stubGlobal('foundry', {
            abstract: { TypeDataModel: Base },
            data: { fields: {} },
            applications: { api: { ApplicationV2: Base, DialogV2: Base, HandlebarsApplicationMixin: () => Base } },
        });
        const { GM_VIEW_ACTIONS } = await import('../../../src/ui/gm-view/actions');
        vi.unstubAllGlobals();
        const handled = new Set(Object.keys(GM_VIEW_ACTIONS));
        expect([...used].filter((action) => !handled.has(action))).toEqual([]);
        expect([...handled].filter((action) => !used.has(action))).toEqual([]);
    });
});

describe('a GM view button whose write fails', () => {
    it('is logged and the GM told, never an unhandled rejection', async () => {
        class Base {}
        const notified: string[] = [];
        vi.stubGlobal('foundry', {
            abstract: { TypeDataModel: Base },
            data: { fields: {} },
            applications: { api: { ApplicationV2: Base, DialogV2: Base, HandlebarsApplicationMixin: () => Base } },
        });
        vi.stubGlobal('game', { i18n: { localize: (key: string) => key } });
        vi.stubGlobal('ui', { notifications: { error: (text: string) => notified.push(text) } });
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { reported } = await import('../../../src/ui/gm-view/actions');
        const failing = reported(async () => {
            throw new Error('refused');
        });
        await expect(
            failing.call({} as never, new Event('click') as PointerEvent, {} as HTMLElement),
        ).resolves.toBeUndefined();
        expect(notified).toEqual(['PF2EInfiltrator.Errors.ActionFailed']);
        vi.unstubAllGlobals();
    });
});
