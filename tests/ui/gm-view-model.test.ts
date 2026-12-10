import { describe, expect, it } from 'vitest';
import type { RunState } from '../../src/rules/reducer/state';
import type { CardSubject } from '../../src/rules/schema/card';
import { type GmViewInput, logModel, objectivesModel, statusModel } from '../../src/ui/gm-view/model';
import { design, twoOptions } from '../rules/helpers';
import { reduce } from '../../src/rules/reducer';
import { adjustAp, adjustIp, endRound, logOf, partyOf, play, result, start, undo } from '../rules/reducer/helpers';

const parts = {
    awareness: {
        failAt: 12,
        bands: [
            { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
            { id: 'alert', name: 'Alert', thresholds: [{ id: 'alert-1', from: 3, dcIncrease: 1 }] },
        ],
    },
    startOptions: [{ id: 'quiet', label: 'A quiet night' }],
    objectives: [
        { id: 'inside', name: 'Get inside', obstacles: ['door', 'wall'], order: 'strict' as const },
        { id: 'secret', name: 'Secret way', hidden: true, obstacles: ['ghost'] },
    ],
    obstacles: [
        { id: 'door', name: 'The Door', scope: 'group' as const, ip: 2, options: twoOptions() },
        { id: 'wall', name: 'The Wall', scope: 'individual' as const, ip: 1, options: twoOptions() },
    ],
};

const party = partyOf(2);

function input(state: RunState, extra: Partial<GmViewInput> = {}): GmViewInput {
    return {
        design: design(parts),
        state,
        members: party.members,
        partyFound: true,
        shown: [],
        pickedPcs: new Map(),
        ...extra,
    };
}

describe('statusModel', () => {
    it('shows the round, both pools, the total, the band and the DC increase', () => {
        const state = play(parts, [start('quiet'), adjustAp('visible', 2), adjustAp('hidden', 1), endRound()], party);
        expect(statusModel(input(state))).toEqual({
            round: 2,
            ap: { visible: 3, hidden: 1 },
            totalAp: 4,
            failAt: 12,
            band: 'Alert',
            dcIncrease: 1,
            noParty: false,
        });
    });

    it('warns when there is no party', () => {
        expect(statusModel(input(play(parts, [start()]), { partyFound: false })).noParty).toBe(true);
    });
});

describe('objectivesModel', () => {
    const state = play(
        parts,
        [start(), result('door', 'success'), adjustIp({ obstacle: 'wall', amount: 1, pc: 'pc2' })],
        party,
    );

    it('lists the objectives with their progress, and each obstacle in order with its status and IP', () => {
        const [inside, secret] = objectivesModel(input(state));
        expect(inside).toMatchObject({ id: 'inside', name: 'Get inside', hidden: false, complete: false });
        expect(inside.obstacles.map(({ id, status, ip, need }) => ({ id, status, ip, need }))).toEqual([
            { id: 'door', status: 'open', ip: 1, need: 2 },
            { id: 'wall', status: 'locked', ip: undefined, need: 1 },
        ]);
        expect(secret).toMatchObject({ hidden: true, obstacles: [] });
    });

    it('names the obstacle a strictly ordered one waits for', () => {
        const [inside] = objectivesModel(input(state));
        expect(inside.obstacles[1].lockedAfter).toBe('The Door');
        expect(inside.obstacles[0].lockedAfter).toBeUndefined();
    });

    it('gives an individual obstacle a chip for each PC, marking who is done and who is picked', () => {
        const [inside] = objectivesModel(input(state, { pickedPcs: new Map([['wall', 'pc1']]) }));
        expect(inside.obstacles[1]).toMatchObject({
            individual: true,
            pcs: [
                { id: 'pc1', name: 'PC 1', ip: 0, done: false, picked: true },
                { id: 'pc2', name: 'PC 2', ip: 1, done: true, picked: false },
            ],
        });
        expect(inside.obstacles[0]).toMatchObject({ individual: false, pcs: [] });
    });

    it('holds back the controls of an individual obstacle until a party member is picked', () => {
        const needsPc = (pickedPcs: Map<string, string>) =>
            objectivesModel(input(state, { pickedPcs }))[0].obstacles.map((obstacle) => obstacle.needsPc);
        expect(needsPc(new Map())).toEqual([false, true]);
        expect(needsPc(new Map([['wall', 'pc1']]))).toEqual([false, false]);
        expect(needsPc(new Map([['wall', 'someone-who-left']]))).toEqual([false, true]);
    });

    it('marks the obstacles whose card players can see', () => {
        const shown: CardSubject[] = [{ kind: 'obstacle', id: 'wall' }];
        const [inside] = objectivesModel(input(state, { shown }));
        expect(inside.obstacles.map(({ shown: isShown }) => isShown)).toEqual([false, true]);
    });
});

describe('logModel', () => {
    it('lists every event newest first, with its round, ids shown by name, and undone ones kept', () => {
        const state = play(parts, [start('quiet'), result('door', 'failure', { pc: 'pc1' }), endRound()], party);
        const rows = logModel(input(state));
        expect(rows.map(({ id, kind, round }) => ({ id, kind, round }))).toEqual([
            { id: 'e3', kind: 'endRound', round: 1 },
            { id: 'e2', kind: 'result', round: 1 },
            { id: 'e1', kind: 'start', round: 1 },
        ]);
        expect(rows[1].details).toEqual({ target: 'The Door', degree: 'failure', pc: 'PC 1', source: 'button' });
        expect(rows[2].details).toEqual({ startOption: 'A quiet night' });
    });

    it('marks an orphaned event and keeps an id the design no longer has as it is', () => {
        const state = play(parts, [start(), result('gone', 'success')], party);
        const [orphan] = logModel(input(state));
        expect(orphan).toMatchObject({ orphaned: true, undone: false, details: { target: 'gone' } });
    });

    it('marks an undone event', () => {
        const state = reduce(design(parts), party, undo(logOf(start(), endRound()), 'e2'));
        expect(logModel(input(state)).map(({ undone }) => undone)).toEqual([true, false]);
    });
});
