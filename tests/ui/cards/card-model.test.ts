import { describe, expect, it } from 'vitest';
import type { WayThrough } from '../../../src/rules/player-cards';
import type { StatusStrip } from '../../../src/rules/player-view';
import { type CardViewer, stripView, wayRows } from '../../../src/ui/cards/card-model';

const sluggify = (text: string) => text.trim().toLowerCase().replace(/\s+/g, '-');
const player = (has: string[] = []): CardViewer => ({
    isGm: false,
    pcs: ['pc1'],
    hasStatistic: (s) => has.includes(s),
});
const gm: CardViewer = { isGm: true, pcs: [], hasStatistic: () => false };

const way = (roll: WayThrough['roll']): WayThrough => ({
    element: 'gate',
    option: 'x',
    roll,
    approach: 'Somehow.',
    difficulty: 'none',
    secret: false,
});
const link = () => ({ kind: 'check' as const, text: '@Check[stealth|dc:20]' });

describe('wayRows', () => {
    it('links a skill for anyone, and a Lore only for a player whose character has it', () => {
        const lore = way({ kind: 'lore', name: 'Gate Lore' });
        expect(wayRows([way({ kind: 'skill', skill: 'stealth' })], link, player(), sluggify)[0].link.kind).toBe(
            'check',
        );
        expect(wayRows([lore], link, player(), sluggify)[0].link).toEqual({ kind: 'gmResolves' });
        expect(wayRows([lore], link, player(['gate-lore']), sluggify)[0].link.kind).toBe('check');
        expect(wayRows([lore], link, gm, sluggify)[0].link.kind).toBe('check');
    });

    it('says the GM resolves a roll the rules give no link for', () => {
        expect(wayRows([way({ kind: 'strike' })], () => ({ kind: 'gmResolves' }), player(), sluggify)[0].link).toEqual({
            kind: 'gmResolves',
        });
        expect(wayRows([way({ kind: 'flat' })], () => undefined, player(), sluggify)[0].link).toEqual({
            kind: 'gmResolves',
        });
    });
});

describe('stripView', () => {
    const strip: StatusStrip = {
        band: { name: 'Uneasy', playerText: 'Doors are checked.' },
        visibleAp: 3,
        edgePoints: [
            { id: 'e1', name: 'A Key', playerText: 'Opens a door.', restriction: 'Doors only', holder: 'pc1' },
        ],
        timers: [{ playerText: 'The watch comes.', roundsLeft: 2 }],
    };
    const all = { band: true, edgePoints: true, visibleAp: true };
    const names = (pc: string) => (pc === 'pc1' ? 'Asha' : undefined);

    it('shows the band, the Edge Points by name, restriction and holder, and the timers', () => {
        expect(stripView(strip, all, names)).toEqual({
            band: strip.band,
            visibleAp: 3,
            edgePoints: [{ name: 'A Key', playerText: 'Opens a door.', restriction: 'Doors only', holderName: 'Asha' }],
            timers: strip.timers,
        });
    });

    it('leaves out what the world settings turn off, and is absent when nothing is left', () => {
        const view = stripView(strip, { ...all, band: false, edgePoints: false }, names);
        expect(view).not.toHaveProperty('band');
        expect(view?.edgePoints).toEqual([]);
        expect(
            stripView(
                { edgePoints: strip.edgePoints, timers: [] },
                { band: true, edgePoints: false, visibleAp: false },
                names,
            ),
        ).toBeUndefined();
    });
});
