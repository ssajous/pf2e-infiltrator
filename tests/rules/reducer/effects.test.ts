import { describe, expect, it } from 'vitest';
import { reduce } from '../../../src/rules/reducer';
import { design as designOf, optionInput, twoOptions } from '../helpers';
import { applyOptionEffect, apReason, edgePointGrant, flagChange, logOf, partyOf, play, result, undo } from './helpers';

const pass = { name: 'Pass', playerText: 'A stamped pass', gmTruth: 'Genuine', kind: 'good' as const };
const reason = (id: string, effects: object[]) => ({ id, label: id, effects: effects as never });
const grant = (edgePoint: string | object) => ({ kind: 'grantEdgePoint', edgePoint });
/** A good Edge Point as it is first held. */
const fresh = { spent: false, poisoned: false, suggests: 'success' };

describe('Edge Points granted', () => {
    const library = {
        edgeLibrary: [
            { id: 'pass', ...pass },
            { id: 'tip', name: 'Tip', kind: 'leaky' as const, hiddenAp: { amount: 1, when: 'spent' as const } },
        ],
        awareness: {
            failAt: 20,
            reasons: [
                reason('favour', [grant('pass')]),
                reason('windfall', [grant('tip'), grant({ name: 'Rope' }), grant('pass')]),
                reason('nothing', [grant('gone')]),
            ],
        },
    };

    it('holds none before any is granted', () => {
        expect(play(library, []).edgePoints).toEqual([]);
    });

    it('holds an Edge Point granted by an event under the id of that event, with the whole Edge Point', () => {
        const state = play(library, [edgePointGrant(pass, 'pass')]);
        expect(state.edgePoints).toEqual([{ id: 'e1', edgePoint: pass, libraryId: 'pass', grantedBy: 'e1', ...fresh }]);
        expect(state.log[0].changes).toEqual([{ kind: 'edgePointGranted', edgePoint: 'e1' }]);
    });

    it('never makes a grant an orphan when its library entry is gone, since the grant is a copy', () => {
        const state = play({}, [edgePointGrant(pass, 'pass')]);
        expect(state.edgePoints).toHaveLength(1);
        expect(state.orphans).toEqual([]);
    });

    it('copies a library Edge Point granted by an effect, and gives it the event id and its number', () => {
        const state = play(library, [apReason('favour')]);
        const byFavour = { element: 'favour', list: 'effects', grant: 0 };
        expect(state.edgePoints).toEqual([
            { id: 'e1-1', edgePoint: pass, libraryId: 'pass', grantedBy: 'e1', origin: byFavour, ...fresh },
        ]);
        expect(state.log[0].changes).toEqual([{ kind: 'edgePointGranted', edgePoint: 'e1-1' }]);
    });

    it('numbers several grants of one event in the order their effects apply', () => {
        const state = play(library, [apReason('windfall'), apReason('favour')]);
        expect(state.edgePoints.map(({ id, edgePoint, libraryId }) => [id, edgePoint.name, libraryId])).toEqual([
            ['e1-1', 'Tip', 'tip'],
            ['e1-2', 'Rope', undefined],
            ['e1-3', 'Pass', 'pass'],
            ['e2-1', 'Pass', 'pass'],
        ]);
        expect('libraryId' in state.edgePoints[1]).toBe(false);
    });

    it('grants nothing for a library id the design lacks', () => {
        const state = play(library, [apReason('nothing')]);
        expect(state.edgePoints).toEqual([]);
        expect(state.log[0].changes).toEqual([]);
    });

    it('takes the Edge Point away again when its event is undone, and keeps the ids of the others', () => {
        const log = logOf(apReason('favour'), edgePointGrant(pass), apReason('favour'));
        const state = reduce(designOf(library), partyOf(), undo(log, 'e1'));
        expect(state.edgePoints.map(({ id }) => id)).toEqual(['e2', 'e3-1']);
    });

    it('follows the design for an Edge Point an effect granted: a changed or removed library entry changes it', () => {
        const log = logOf(apReason('favour'));
        const [original, tip] = library.edgeLibrary;
        const renamed = { ...library, edgeLibrary: [{ ...original, name: 'Forged Pass' }, tip] };
        expect(reduce(designOf(renamed), partyOf(), log).edgePoints[0].edgePoint.name).toBe('Forged Pass');
        const removed = { ...library, edgeLibrary: [tip] };
        expect(reduce(designOf(removed), partyOf(), log).edgePoints).toEqual([]);
    });

    it('counts held Edge Points as unspent for conditions', () => {
        const gate = {
            id: 'gate',
            name: 'Gate',
            scope: 'group' as const,
            ip: 1,
            options: twoOptions(),
            requirements: { condition: { kind: 'unspentEdgePoints' as const, equals: 0 } },
        };
        const desperate = { ...library, obstacles: [gate] };
        expect(play(desperate, []).obstacles.gate.status).toBe('open');
        expect(play(desperate, [apReason('favour')]).obstacles.gate.status).toBe('locked');
    });
});

describe('reminder effects', () => {
    const note = { kind: 'bonusNote', text: '+1 circumstance to the next check' };
    const fight = { kind: 'encounterNote', text: 'Two guards attack' };
    const design = { awareness: { failAt: 20, reasons: [reason('brawl', [{ kind: 'ap', amount: 2 }, note, fight])] } };

    it('are shown in the entry of the event that carried them, and change nothing', () => {
        const state = play(design, [apReason('brawl')]);
        expect(state.log[0].changes).toEqual([{ kind: 'ap', pool: 'visible', amount: 2 }, note, fight]);
        expect(state.ap.total).toBe(2);
    });
});

describe('the effects of an option when the result did not name it', () => {
    const loud = [
        { kind: 'ap', amount: 1 },
        { kind: 'bonusNote', text: 'Everyone heard that' },
    ];
    const jams = { onSuccess: [{ kind: 'setFlag', flag: 'jammed' }], closedWhen: { kind: 'flag', flag: 'jammed' } };
    const design = {
        flags: [{ id: 'jammed', label: 'Jammed' }],
        obstacles: [
            {
                id: 'door',
                name: 'Door',
                scope: 'group' as const,
                ip: 5,
                options: [optionInput('pick'), optionInput('force', { onSuccess: loud }), optionInput('wedge', jams)],
            },
            { id: 'wall', name: 'Wall', scope: 'group' as const, ip: 5, options: twoOptions() },
        ],
    };
    const pending = (steps: Parameters<typeof play>[1]) => play(design, steps).obstacles.door.pendingOptionEffects;

    it('has nothing pending before a result', () => {
        expect(pending([])).toEqual([]);
        expect(play(design, []).obstacles.wall.pendingOptionEffects).toEqual([]);
    });

    it('offers the options that have effects after a success that named no option, and applies none of them', () => {
        const state = play(design, [result('door', 'success')]);
        expect(state.obstacles.door.pendingOptionEffects).toEqual(['force', 'wedge']);
        expect(state.ap.total).toBe(0);
        expect(state.log[0].changes).toEqual([{ kind: 'ip', obstacle: 'door', amount: 1 }]);
    });

    it('offers nothing after a success that named its option, whose effects were applied with it', () => {
        expect(pending([result('door', 'success', { option: 'force' })])).toEqual([]);
        expect(pending([result('door', 'success', { option: 'pick' })])).toEqual([]);
    });

    it('offers nothing after a failure, and nothing on an obstacle whose options have no effects', () => {
        expect(pending([result('door', 'failure')])).toEqual([]);
        expect(pending([result('door', 'success'), result('door', 'failure')])).toEqual([]);
        expect(play(design, [result('wall', 'success')]).obstacles.wall.pendingOptionEffects).toEqual([]);
    });

    it('applies the effects of one option on their own, shows its reminders, and stops offering', () => {
        const state = play(design, [result('door', 'success'), applyOptionEffect('door', 'force')]);
        expect(state.ap.total).toBe(1);
        expect(state.log[1].changes).toEqual([
            { kind: 'ap', pool: 'visible', amount: 1 },
            { kind: 'bonusNote', text: 'Everyone heard that' },
        ]);
        expect(state.obstacles.door.pendingOptionEffects).toEqual([]);
        expect(state.obstacles.door.ip).toBe(1);
    });

    it('applies an option effect whenever the GM asks, pending or not', () => {
        expect(play(design, [applyOptionEffect('door', 'force')]).ap.total).toBe(1);
    });

    it('does not record a success on the obstacle or the option, which only a result does', () => {
        const state = play(design, [applyOptionEffect('door', 'wedge')]);
        expect(state.flags.jammed).toBe(true);
        expect(state.obstacles.door.ip).toBe(0);
    });

    it('gives IP that an option effect grants on an individual obstacle to the PC the event names', () => {
        const helps = { onSuccess: [{ kind: 'ip', obstacle: 'climb', amount: 1 }] };
        const climb = { id: 'climb', name: 'Climb', scope: 'individual' as const, ip: 2, options: twoOptions() };
        const rope = {
            id: 'rope',
            name: 'Rope',
            scope: 'group' as const,
            ip: 2,
            options: [optionInput('throw', helps)],
        };
        const parts = { obstacles: [rope, climb] };
        const named = play(parts, [applyOptionEffect('rope', 'throw', 'pc2')]);
        expect(named.obstacles.climb.pcs.pc2).toEqual({ ip: 1, done: false });
        expect(named.log[0].changes).toEqual([{ kind: 'ip', obstacle: 'climb', amount: 1, pc: 'pc2' }]);
        expect(play(parts, [applyOptionEffect('rope', 'throw')]).log[0].changes).toEqual([]);
    });

    it('does not offer an option that is closed', () => {
        expect(pending([flagChange('jammed', true), result('door', 'success')])).toEqual(['force']);
    });

    it('lists an option effect on an obstacle or an option the design lacks as an orphan', () => {
        const noObstacle = play(design, [applyOptionEffect('gone', 'force')]);
        expect(noObstacle.log[0].missing).toEqual({ expected: ['obstacle'], id: 'gone' });
        const noOption = play(design, [applyOptionEffect('door', 'gone')]);
        expect(noOption.log[0].missing).toEqual({ expected: ['obstacle'], id: 'door', option: 'gone' });
        expect(noOption.orphans).toHaveLength(1);
    });
});
