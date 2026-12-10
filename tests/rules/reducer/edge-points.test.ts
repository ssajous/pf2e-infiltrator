import { describe, expect, it } from 'vitest';
import { reduce } from '../../../src/rules/reducer';
import type { EdgePoint } from '../../../src/rules/schema/edge-points';
import { design as designOf, twoOptions } from '../helpers';
import {
    apReason,
    edgePointGrant,
    edgePointHolder,
    edgePointReveal,
    edgePointSpend,
    logOf,
    partyOf,
    play,
    undo,
} from './helpers';

const point = (name: string, extra: Partial<EdgePoint> = {}): EdgePoint =>
    ({ name, playerText: '', gmTruth: '', kind: 'good', ...extra }) as EdgePoint;
const good = point('Pass');
const dud = point('Stale Tip', { kind: 'dud' });
const cursed = point('False Plan', { kind: 'cursed' });
const leakyWhenSpent = point('Loose Lips', { kind: 'leaky', hiddenAp: { amount: 2, when: 'spent' } });
const leakyWhenGained = point('Watched Friend', { kind: 'leaky', hiddenAp: { amount: 1, when: 'gained' } });
const paperwork = point('Manifest', { restriction: { text: 'Paperwork only', targets: ['clerks', 'porter'] } });

const obstacle = (id: string) => ({ id, name: id, scope: 'group' as const, ip: 2, options: twoOptions() });
const design = {
    awareness: {
        failAt: 30,
        reasons: [{ id: 'gift', label: 'Gift', effects: [{ kind: 'grantEdgePoint' as const, edgePoint: 'watched' }] }],
    },
    obstacles: [obstacle('clerks'), obstacle('door')],
    complications: [
        { id: 'porter', name: 'Porter', automaticResult: {} },
        { id: 'dog', name: 'Dog', automaticResult: {} },
    ],
    edgeLibrary: [{ id: 'watched', ...leakyWhenGained }],
};

describe('a held Edge Point', () => {
    it('is listed with its truth, unspent, unrevealed and with no holder', () => {
        expect(play(design, [edgePointGrant(cursed)]).edgePoints).toEqual([
            { id: 'e1', edgePoint: cursed, grantedBy: 'e1', spent: false, poisoned: true, suggests: 'criticalFailure' },
        ]);
    });

    it('goes to the holder the grant names', () => {
        expect(play(design, [edgePointGrant(good, undefined, 'pc2')]).edgePoints[0]).toMatchObject({ holder: 'pc2' });
    });

    it('lets the GM set, change and clear the holder', () => {
        const set = play(design, [edgePointGrant(good), edgePointHolder('e1', 'pc1')]);
        expect(set.edgePoints[0].holder).toBe('pc1');
        expect(set.log[1].changes).toEqual([{ kind: 'edgePointHolder', edgePoint: 'e1', holder: 'pc1' }]);

        const changed = play(design, [edgePointGrant(good, undefined, 'pc1'), edgePointHolder('e1', 'pc3')]);
        expect(changed.edgePoints[0].holder).toBe('pc3');

        const cleared = play(design, [edgePointGrant(good, undefined, 'pc1'), edgePointHolder('e1')]);
        expect('holder' in cleared.edgePoints[0]).toBe(false);
        expect(cleared.log[1].changes).toEqual([{ kind: 'edgePointHolder', edgePoint: 'e1' }]);
    });

    it('records nothing when the holder is already the one named', () => {
        const state = play(design, [edgePointGrant(good, undefined, 'pc1'), edgePointHolder('e1', 'pc1')]);
        expect(state.log[1].changes).toEqual([]);
    });

    it('is gone when its grant is undone, and what was done to it afterwards then does nothing', () => {
        const log = logOf(edgePointGrant(leakyWhenSpent), edgePointHolder('e1', 'pc1'), edgePointSpend('e1'));
        const state = reduce(designOf(design), partyOf(), undo(log, 'e1'));
        expect(state.edgePoints).toEqual([]);
        expect(state.ap.hidden).toBe(0);
        expect(state.log.map((entry) => entry.changes)).toEqual([[], [], []]);
        expect(state.orphans).toEqual([]);
    });
});

describe('what an Edge Point really does', () => {
    // GM Core pg. 196 to 199, Edge Points (https://2e.aonprd.com/Rules.aspx?ID=3070): an Edge Point turns a failed
    // check into a success. The poisoned kinds are the module's (spec section 8).
    it.each([
        ['a good one', good, false, 'success'],
        ['a dud', dud, true, undefined],
        ['a cursed one', cursed, true, 'criticalFailure'],
        ['a leaky one', leakyWhenSpent, true, 'success'],
    ] as const)('tells the GM which result to offer after %s is spent', (_label, edgePoint, poisoned, suggests) => {
        const [held] = play(design, [edgePointGrant(edgePoint)]).edgePoints;
        expect(held.poisoned).toBe(poisoned);
        expect(held.suggests).toBe(suggests);
        expect('suggests' in held).toBe(suggests !== undefined);
    });

    it('marks it used when it is spent, and applies no result by itself', () => {
        const state = play(design, [edgePointGrant(cursed), edgePointSpend('e1')]);
        expect(state.edgePoints[0].spent).toBe(true);
        expect(state.log[1].changes).toEqual([{ kind: 'edgePointSpent', edgePoint: 'e1' }]);
        expect(state.ap.total).toBe(0);
    });

    it.each([
        ['a good one', good],
        ['a dud', dud],
        ['a cursed one', cursed],
    ] as const)('costs nothing when %s is gained and nothing when it is spent', (_label, edgePoint) => {
        const state = play(design, [edgePointGrant(edgePoint), edgePointSpend('e1')]);
        expect(state.ap).toMatchObject({ visible: 0, hidden: 0 });
        expect(state.log.map((entry) => entry.changes)).toEqual([
            [{ kind: 'edgePointGranted', edgePoint: 'e1' }],
            [{ kind: 'edgePointSpent', edgePoint: 'e1' }],
        ]);
    });

    it('spends an Edge Point once', () => {
        const state = play(design, [edgePointGrant(leakyWhenSpent), edgePointSpend('e1'), edgePointSpend('e1')]);
        expect(state.ap.hidden).toBe(2);
        expect(state.log[2].changes).toEqual([]);
    });

    it('adds the hidden AP of a leaky one when it is spent, if that is when it leaks', () => {
        expect(play(design, [edgePointGrant(leakyWhenSpent)]).ap.hidden).toBe(0);
        const state = play(design, [edgePointGrant(leakyWhenSpent), edgePointSpend('e1')]);
        expect(state.ap).toMatchObject({ visible: 0, hidden: 2 });
        expect(state.log[1].changes).toEqual([
            { kind: 'edgePointSpent', edgePoint: 'e1' },
            { kind: 'ap', pool: 'hidden', amount: 2 },
        ]);
    });

    it('adds the hidden AP of a leaky one when it is gained, if it leaks then, and not again when spent', () => {
        const gained = play(design, [edgePointGrant(leakyWhenGained)]);
        expect(gained.ap.hidden).toBe(1);
        expect(gained.log[0].changes).toEqual([
            { kind: 'edgePointGranted', edgePoint: 'e1' },
            { kind: 'ap', pool: 'hidden', amount: 1 },
        ]);
        expect(play(design, [edgePointGrant(leakyWhenGained), edgePointSpend('e1')]).ap.hidden).toBe(1);
    });

    it('leaks the same when an effect granted it', () => {
        expect(play(design, [apReason('gift')]).ap.hidden).toBe(1);
    });

    it('takes the hidden AP back when the spend is undone', () => {
        const log = logOf(edgePointGrant(leakyWhenSpent), edgePointSpend('e1'));
        const state = reduce(designOf(design), partyOf(), undo(log, 'e2'));
        expect(state.ap.hidden).toBe(0);
        expect(state.edgePoints[0].spent).toBe(false);
    });
});

describe('revealing an Edge Point', () => {
    const held = (...steps: Parameters<typeof play>[1]) =>
        play(design, [edgePointGrant(dud, undefined, 'pc1'), ...steps]).edgePoints[0];

    it('is revealed to nobody until the GM says so', () => {
        expect('revealedTo' in play(design, [edgePointGrant(dud)]).edgePoints[0]).toBe(false);
    });

    it('is revealed to everyone, or to the PC who holds it when the GM reveals it', () => {
        const everyone = play(design, [edgePointGrant(dud, undefined, 'pc1'), edgePointReveal('e1', 'everyone')]);
        expect(everyone.edgePoints[0].revealedTo).toBe('everyone');
        expect(everyone.log[1].changes).toEqual([{ kind: 'edgePointRevealed', edgePoint: 'e1', to: 'everyone' }]);

        const holder = play(design, [edgePointGrant(dud, undefined, 'pc1'), edgePointReveal('e1', 'holder')]);
        expect(holder.edgePoints[0].revealedTo).toEqual(['pc1']);
        expect(holder.log[1].changes).toEqual([
            { kind: 'edgePointRevealed', edgePoint: 'e1', to: 'holder', pc: 'pc1' },
        ]);
    });

    it('is revealed to everyone when it is revealed to a holder it does not have at that moment', () => {
        const state = play(design, [edgePointGrant(dud), edgePointReveal('e1', 'holder')]);
        expect(state.edgePoints[0].revealedTo).toBe('everyone');
        expect(state.log[1].changes).toEqual([{ kind: 'edgePointRevealed', edgePoint: 'e1', to: 'everyone' }]);
    });

    it('stays with the PC it was revealed to when the holder is cleared, and goes to nobody else', () => {
        expect(held(edgePointReveal('e1', 'holder'), edgePointHolder('e1')).revealedTo).toEqual(['pc1']);
    });

    it('stays with the PC it was revealed to when the holder changes: the new holder has not been told', () => {
        const changed = held(edgePointReveal('e1', 'holder'), edgePointHolder('e1', 'pc3'));
        expect(changed).toMatchObject({ holder: 'pc3', revealedTo: ['pc1'] });
    });

    it('adds up: to one holder, then to the next, then to everyone', () => {
        const two = held(
            edgePointReveal('e1', 'holder'),
            edgePointHolder('e1', 'pc3'),
            edgePointReveal('e1', 'holder'),
        );
        expect(two.revealedTo).toEqual(['pc1', 'pc3']);
        const all = held(edgePointReveal('e1', 'holder'), edgePointReveal('e1', 'everyone'));
        expect(all.revealedTo).toBe('everyone');
    });

    it('records nothing for a reveal that tells nobody new', () => {
        const again = play(design, [
            edgePointGrant(dud, undefined, 'pc1'),
            edgePointReveal('e1', 'holder'),
            edgePointReveal('e1', 'holder'),
        ]);
        expect(again.log[2].changes).toEqual([]);
        const known = play(design, [
            edgePointGrant(dud, undefined, 'pc1'),
            edgePointReveal('e1', 'everyone'),
            edgePointReveal('e1', 'holder'),
        ]);
        expect(known.log[2].changes).toEqual([]);
        expect(known.edgePoints[0].revealedTo).toBe('everyone');
    });
});

describe('unspent Edge Points', () => {
    const gate = {
        ...obstacle('gate'),
        requirements: { condition: { kind: 'unspentEdgePoints' as const, equals: 1 } },
    };
    const status = (steps: Parameters<typeof play>[1]) =>
        play({ ...design, obstacles: [gate] }, steps).obstacles.gate.status;

    it('are the ones held and not spent, poisoned or not', () => {
        expect(status([])).toBe('locked');
        expect(status([edgePointGrant(dud)])).toBe('open');
        expect(status([edgePointGrant(dud), edgePointGrant(good)])).toBe('locked');
        expect(status([edgePointGrant(dud), edgePointGrant(good), edgePointSpend('e2')])).toBe('open');
    });
});

describe('where an Edge Point can be used', () => {
    it('is usable anywhere without a restriction, and only on the targets of a restriction that names some', () => {
        const state = play(design, [edgePointGrant(good), edgePointGrant(paperwork)]);
        expect(state.obstacles.clerks.usableEdgePoints).toEqual(['e1', 'e2']);
        expect(state.obstacles.door.usableEdgePoints).toEqual(['e1']);
        expect(state.complications.porter.usableEdgePoints).toEqual(['e1', 'e2']);
        expect(state.complications.dog.usableEdgePoints).toEqual(['e1']);
    });

    it('is usable anywhere when its restriction is only words', () => {
        const wordsOnly = point('Livery', { restriction: { text: 'Only to keep up a cover', targets: [] } });
        expect(play(design, [edgePointGrant(wordsOnly)]).obstacles.door.usableEdgePoints).toEqual(['e1']);
    });

    it('is no longer offered once spent, and the hint never stops a spend', () => {
        const state = play(design, [edgePointGrant(paperwork), edgePointSpend('e1')]);
        expect(state.obstacles.clerks.usableEdgePoints).toEqual([]);
        expect(state.edgePoints[0].spent).toBe(true);
    });
});
