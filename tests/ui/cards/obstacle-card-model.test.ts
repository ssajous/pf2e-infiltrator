import { describe, expect, it } from 'vitest';
import type { RunState } from '../../../src/rules/reducer/state';
import { type CardViewer, obstacleCard } from '../../../src/ui/cards/obstacle-card-model';
import { design, optionInput } from '../../rules/helpers';
import { adjustAp, adjustIp, endRound, partyOf, play, result, start } from '../../rules/reducer/helpers';

const sluggify = (text: string): string => text.trim().toLowerCase().replace(/\s+/g, '-');

const player = (extra: Partial<CardViewer> = {}): CardViewer => ({
    isGm: false,
    pc: 'pc1',
    hasStatistic: () => true,
    ...extra,
});
const gm: CardViewer = { isGm: true, hasStatistic: () => false };

const parts = {
    awareness: {
        failAt: 20,
        bands: [
            { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
            { id: 'alert', name: 'Alert', thresholds: [{ id: 'alert-1', from: 3, dcIncrease: 2 }] },
        ],
    },
    flags: [{ id: 'gate-shut', label: 'The gate is shut' }],
    obstacles: [
        {
            id: 'gate',
            name: 'The Gate',
            scope: 'group' as const,
            ip: 2,
            art: 'gate.webp',
            sizeNote: 'Two guards.',
            playerText: 'A gate in the wall.',
            gmText: 'The guards are bored.',
            options: [
                optionInput('talk', { roll: { kind: 'skill', skill: 'deception' }, dc: { kind: 'fixed', value: 18 } }),
                optionInput('sneak', { secret: true, dc: { kind: 'fixed', value: 16 }, difficulty: 'easier' }),
                optionInput('force', { roll: { kind: 'strike' }, dc: { kind: 'fixed', value: 20 } }),
                optionInput('know', { roll: { kind: 'lore', name: 'Gate Lore' }, dc: { kind: 'fixed', value: 15 } }),
                optionInput('climb', {
                    closedWhen: { kind: 'flag', flag: 'gate-shut' },
                    dc: { kind: 'fixed', value: 15 },
                }),
            ],
        },
        {
            id: 'wall',
            name: 'The Wall',
            scope: 'individual' as const,
            ip: 1,
            options: [optionInput('climb'), optionInput('jump')],
        },
    ],
};

const theDesign = design(parts);
const gate = theDesign.obstacles[0];
const wall = theDesign.obstacles[1];

function cardFor(state: RunState, viewer: CardViewer, obstacle = gate) {
    return obstacleCard({
        runId: 'run1',
        obstacle,
        state: state.obstacles[obstacle.id],
        viewer,
        sluggify,
        label: 'Roll',
    });
}

describe('obstacleCard', () => {
    const fresh = play(parts, [start()]);

    it('shows the art, the size note and the player text, and never the GM text', () => {
        const card = cardFor(fresh, player());
        expect(card).toMatchObject({ name: 'The Gate', art: 'gate.webp', sizeNote: 'Two guards.' });
        expect(card.playerText).toBe('A gate in the wall.');
        expect(JSON.stringify(card)).not.toContain('bored');
    });

    it('lists each open option with its difficulty, what is rolled, the approach and a roll link', () => {
        const [talk] = cardFor(fresh, player()).rows;
        expect(talk).toMatchObject({
            option: 'talk',
            difficulty: 'easier',
            roll: { kind: 'skill', skill: 'deception' },
        });
        expect(talk.link).toEqual({
            kind: 'check',
            text: '@Check[type:deception|dc:18|showDC:gm|options:pf2e-infiltrator:run1:gate:talk]{Roll}',
        });
    });

    it('rolls a secret option as a secret check', () => {
        const sneak = cardFor(fresh, player()).rows.find(({ option }) => option === 'sneak');
        expect(sneak?.link).toMatchObject({ text: expect.stringContaining('|traits:secret|') });
    });

    it('rolls against the DC with the DC increase in force', () => {
        const alert = play(parts, [start(), adjustAp('visible', 3)]);
        const [talk] = cardFor(alert, player()).rows;
        expect(talk.link).toMatchObject({ text: expect.stringContaining('|dc:20|') });
    });

    it('leaves a Strike to the GM, and a Lore the viewing character does not have', () => {
        const rows = cardFor(fresh, player({ hasStatistic: (slug) => slug !== 'gate-lore' })).rows;
        expect(rows.find(({ option }) => option === 'force')?.link).toEqual({ kind: 'gmResolves' });
        expect(rows.find(({ option }) => option === 'know')?.link).toEqual({ kind: 'gmResolves' });
    });

    it('links a Lore the viewing character has, and any Lore for the GM', () => {
        const rows = cardFor(fresh, player()).rows;
        expect(rows.find(({ option }) => option === 'know')?.link.kind).toBe('check');
        expect(cardFor(fresh, gm).rows.find(({ option }) => option === 'know')?.link.kind).toBe('check');
    });

    it('does not list a closed option', () => {
        const shut = play({ ...parts, flags: [{ id: 'gate-shut', label: 'Shut', initial: true }] }, [start()]);
        expect(cardFor(shut, player()).rows.map(({ option }) => option)).not.toContain('climb');
    });

    it('gives players no DC anywhere, and the GM a footer of DCs', () => {
        expect(cardFor(fresh, player()).dcs).toBeUndefined();
        expect(cardFor(fresh, gm).dcs).toEqual([
            { option: 'talk', roll: { kind: 'skill', skill: 'deception' }, approach: '', dc: 18 },
            { option: 'sneak', roll: { kind: 'skill', skill: 'stealth' }, approach: '', dc: 16 },
            { option: 'force', roll: { kind: 'strike' }, approach: '', dc: 20 },
            { option: 'know', roll: { kind: 'lore', name: 'Gate Lore' }, approach: '', dc: 15 },
            { option: 'climb', roll: { kind: 'skill', skill: 'stealth' }, approach: '', dc: 15 },
        ]);
    });

    it('says when the obstacle is overcome', () => {
        expect(cardFor(fresh, player()).overcome).toBe(false);
        const done = play(parts, [start(), result('gate', 'criticalSuccess')]);
        expect(cardFor(done, player()).overcome).toBe(true);
    });

    it('tells each player on an individual obstacle whether their own character is done', () => {
        const state = play(parts, [start(), adjustIp({ obstacle: 'wall', amount: 1, pc: 'pc2' }), endRound()]);
        expect(cardFor(state, player({ pc: 'pc2' }), wall).viewerDone).toBe(true);
        expect(cardFor(state, player({ pc: 'pc1' }), wall).viewerDone).toBe(false);
        expect(cardFor(state, gm, wall).viewerDone).toBeUndefined();
        expect(cardFor(state, player(), gate).viewerDone).toBeUndefined();
    });

    it('says nothing about a character who is not in the party', () => {
        const state = play(parts, [start()], partyOf(2));
        expect(cardFor(state, player({ pc: 'stranger' }), wall).viewerDone).toBeUndefined();
    });
});
