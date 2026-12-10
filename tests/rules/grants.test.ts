import { describe, expect, it } from 'vitest';
import { apReasonEvent, edgePointGrantEvent, flagChangeEvent } from '../../src/rules/events';
import { withGrantSnapshot } from '../../src/rules/grants';
import { reduce } from '../../src/rules/reducer';
import { parseRun } from '../../src/rules/schema/run';
import { design as designOf, twoOptions } from './helpers';
import { partyOf, undo } from './reducer/helpers';

// A held Edge Point never changes or disappears when the design is imported again (spec section 7). An event whose
// effects grant Edge Points therefore records what it granted when it is built, and replay uses that record.
const pass = { name: 'Pass', playerText: 'A stamped pass', gmTruth: 'Genuine', kind: 'good' as const };
const watched = {
    name: 'Friend',
    playerText: '',
    gmTruth: 'Watched',
    kind: 'leaky' as const,
    hiddenAp: { amount: 1, when: 'gained' as const },
};
const grant = (edgePoint: string | object) => ({ kind: 'grantEdgePoint' as const, edgePoint: edgePoint as never });
const reason = (id: string, effects: object[]) => ({ id, label: id, effects: effects as never });
const parts = {
    flags: [{ id: 'open', label: 'Open' }],
    awareness: {
        failAt: 20,
        reasons: [
            reason('windfall', [grant('pass'), { kind: 'ap', amount: 1 }, grant({ name: 'Rope' })]),
            reason('noise', [{ kind: 'ap', amount: 1 }]),
        ],
    },
    obstacles: [
        {
            id: 'gate',
            name: 'Gate',
            scope: 'group' as const,
            ip: 1,
            options: twoOptions(),
            autoComplete: { when: { kind: 'flag' as const, flag: 'open' }, effects: [grant('friend')] },
        },
    ],
    edgeLibrary: [
        { id: 'pass', ...pass },
        { id: 'friend', ...watched },
    ],
};
const design = designOf(parts);
const party = partyOf();
const stamp = (id: string, seq: number) => ({ id, seq, time: 1000 + seq, user: 'gm' });
const windfall = apReasonEvent(stamp('e1', 1), 'windfall');
const recorded = withGrantSnapshot(design, party, {}, windfall);
const changed = (edit: (input: typeof parts) => object) => designOf(edit(structuredClone(parts)) as typeof parts);

describe('withGrantSnapshot', () => {
    it('records the Edge Points the effects of an event grant, each with its id and all of itself', () => {
        expect(recorded).toEqual({
            ...windfall,
            granted: [
                { id: 'e1-1', edgePoint: pass, libraryId: 'pass' },
                { id: 'e1-2', edgePoint: { name: 'Rope', playerText: '', gmTruth: '', kind: 'good' } },
            ],
        });
    });

    it('leaves an event that grants nothing as it is', () => {
        const noise = apReasonEvent(stamp('e1', 1), 'noise');
        expect(withGrantSnapshot(design, party, {}, noise)).toBe(noise);
    });

    it('leaves a grant event as it is, since it already stores its Edge Point', () => {
        const event = edgePointGrantEvent(stamp('e1', 1), pass);
        expect(withGrantSnapshot(design, party, {}, event)).toBe(event);
    });

    it('records what the event brings about once it has settled, not only what its own effects grant', () => {
        const opened = withGrantSnapshot(design, party, {}, flagChangeEvent(stamp('e1', 1), 'open', true));
        expect(opened.granted).toEqual([{ id: 'e1-1', edgePoint: watched, libraryId: 'friend' }]);
    });

    it('records against the log so far, so a grant that an earlier event already made is not recorded again', () => {
        const first = flagChangeEvent(stamp('e1', 1), 'open', true);
        const second = flagChangeEvent(stamp('e2', 2), 'open', true);
        expect(withGrantSnapshot(design, party, { e1: first }, second)).toBe(second);
    });

    it('gives an event that the run schema stores unchanged', () => {
        const run = { schemaVersion: 1, designId: 'journal1', partyId: null, hasActed: [], log: { e1: recorded } };
        expect(parseRun(run)).toStrictEqual({ ok: true, run });
    });
});

describe('replaying an event that recorded what it granted', () => {
    const held = (against = design, log: Parameters<typeof reduce>[2] = { e1: recorded }) =>
        reduce(against, party, log).edgePoints.map(({ id, edgePoint, libraryId }) => ({ id, edgePoint, libraryId }));
    const asRecorded = [
        { id: 'e1-1', edgePoint: pass, libraryId: 'pass' },
        { id: 'e1-2', edgePoint: { name: 'Rope', playerText: '', gmTruth: '', kind: 'good' }, libraryId: undefined },
    ];

    it('holds the same Edge Points under the same ids as the replay the record was taken from', () => {
        expect(held()).toEqual(asRecorded);
        expect(held(design, { e1: windfall })).toEqual(asRecorded);
        expect(reduce(design, party, { e1: recorded })).toEqual({
            ...reduce(design, party, { e1: windfall }),
            log: [expect.objectContaining({ event: recorded })],
        });
    });

    it('keeps a held Edge Point as it was when its library entry is changed', () => {
        const renamed = changed((input) => ({
            ...input,
            edgeLibrary: [{ id: 'pass', ...pass, name: 'Forged Pass', kind: 'dud' }],
        }));
        expect(held(renamed)).toEqual(asRecorded);
    });

    it('keeps a held Edge Point when its library entry is removed', () => {
        const removed = changed((input) => ({ ...input, edgeLibrary: [] }));
        expect(held(removed)).toEqual(asRecorded);
    });

    it('keeps them when the effects that granted them are removed, and grants no more when effects are added', () => {
        const noGrants = changed((input) => {
            input.awareness.reasons[0].effects = [{ kind: 'ap', amount: 1 }] as never;
            return input;
        });
        expect(held(noGrants)).toEqual(asRecorded);
        const moreGrants = changed((input) => {
            input.awareness.reasons[0].effects = [
                grant('pass'),
                grant('pass'),
                grant('pass'),
                grant('friend'),
            ] as never;
            return input;
        });
        expect(held(moreGrants)).toEqual(asRecorded);
    });

    it('keeps them when the event becomes an orphan, which still has no other effect', () => {
        const noReason = changed((input) => {
            input.awareness.reasons = [input.awareness.reasons[1]];
            return input;
        });
        const state = reduce(noReason, party, { e1: recorded });
        expect(state.edgePoints.map(({ id }) => id)).toEqual(['e1-1', 'e1-2']);
        expect(state.orphans).toHaveLength(1);
        expect(state.ap.total).toBe(0);
        expect(state.log[0].changes).toEqual([
            { kind: 'edgePointGranted', edgePoint: 'e1-1' },
            { kind: 'edgePointGranted', edgePoint: 'e1-2' },
        ]);
    });

    it('grants each recorded Edge Point once, also when the event still brings the grant about by settling', () => {
        const opened = withGrantSnapshot(design, party, {}, flagChangeEvent(stamp('e1', 1), 'open', true));
        const state = reduce(design, party, { e1: opened });
        expect(state.edgePoints.map(({ id }) => id)).toEqual(['e1-1']);
        expect(state.ap.hidden).toBe(1);
    });

    it('takes them away when the event is undone', () => {
        expect(held(design, undo({ e1: recorded }, 'e1'))).toEqual([]);
    });

    it('follows the design for an event that recorded nothing', () => {
        const removed = changed((input) => ({ ...input, edgeLibrary: [] }));
        expect(held(removed, { e1: windfall }).map(({ id }) => id)).toEqual(['e1-1']);
    });
});
