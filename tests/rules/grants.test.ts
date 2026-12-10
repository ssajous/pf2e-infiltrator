import { describe, expect, it } from 'vitest';
import * as events from '../../src/rules/events';
import { apReasonEvent, edgePointGrantEvent, flagChangeEvent } from '../../src/rules/events';
import { withGrantSnapshot } from '../../src/rules/grants';
import { reduce } from '../../src/rules/reducer';
import { parseRun } from '../../src/rules/schema/run';
import { design as designOf, optionInput, twoOptions } from './helpers';
import { partyOf, undo } from './reducer/helpers';

// A held Edge Point does not change when the design is imported again, and stays held when its library entry or its
// grant effect is edited or removed (spec section 7, which also says when a re-import still loses one). An event
// whose effects grant Edge Points therefore records what it granted when it is built, and replay uses that record.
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
const from = (element: string, list: string, grant: number) => ({ element, list, grant });
const changed = (edit: (input: typeof parts) => object) => designOf(edit(structuredClone(parts)) as typeof parts);

describe('withGrantSnapshot', () => {
    it('records the Edge Points the effects of an event grant, each with its id and all of itself', () => {
        expect(recorded).toEqual({
            ...windfall,
            granted: [
                { id: 'e1-1', edgePoint: pass, libraryId: 'pass', origin: from('windfall', 'effects', 0) },
                {
                    id: 'e1-2',
                    edgePoint: { name: 'Rope', playerText: '', gmTruth: '', kind: 'good' },
                    origin: from('windfall', 'effects', 1),
                },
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
        const origin = from('gate', 'autoComplete', 0);
        expect(opened.granted).toEqual([{ id: 'e1-1', edgePoint: watched, libraryId: 'friend', origin }]);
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

    it('keeps each with the grant that gave it when other effects are put in front of that grant', () => {
        const padded = changed((input) => {
            const [first, ap, second] = input.awareness.reasons[0].effects as object[];
            input.awareness.reasons[0].effects = [ap, first, ap, ap, second] as never;
            return input;
        });
        expect(held(padded)).toEqual(asRecorded);
    });

    it('tells the effect lists of one element apart when the design takes the grant from one of them', () => {
        const door = (onSuccess: object[]) =>
            designOf({
                obstacles: [
                    {
                        id: 'door',
                        name: 'Door',
                        scope: 'group',
                        ip: 2,
                        options: [optionInput('pick', { onSuccess }), optionInput('force')],
                        results: { success: { effects: [grant('friend')] } },
                    },
                ],
                edgeLibrary: parts.edgeLibrary,
            });
        const success = events.resultEvent(stamp('e1', 1), { target: 'door', degree: 'success', option: 'pick' });
        const picked = withGrantSnapshot(door([grant('pass')]), party, {}, success);
        expect(picked.granted?.map(({ id, origin }) => [id, origin.list])).toEqual([
            ['e1-1', 'result'],
            ['e1-2', 'option:pick'],
        ]);
        expect(reduce(door([]), party, { e1: picked }).edgePoints.map(({ id }) => id)).toEqual(['e1-1', 'e1-2']);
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

describe('a record of grants when an earlier event is undone', () => {
    // The record says what an event granted in the log it was appended to. Undoing an earlier event changes what the
    // event brings about, and the record must not grant what the event no longer does.
    const flag = (id: string) => ({ kind: 'flag' as const, flag: id });
    const gate = (id: string, when: object, edgePoint: string) => ({
        id,
        name: id,
        scope: 'group' as const,
        ip: 1,
        options: twoOptions(),
        autoComplete: { when: when as never, effects: [grant(edgePoint)] },
    });
    const twoKeys = { kind: 'all', conditions: [flag('a'), flag('b')] };
    const keyed = (obstacles: object[]) =>
        designOf({
            flags: [
                { id: 'a', label: 'A' },
                { id: 'b', label: 'B' },
            ],
            obstacles: obstacles as never,
            edgeLibrary: [
                { id: 'pass', ...pass },
                { id: 'friend', ...watched },
            ],
        });
    const set = (id: string, seq: number, name: string) => flagChangeEvent(stamp(id, seq), name, true);
    const logOf = (against: ReturnType<typeof keyed>, ...appended: ReturnType<typeof set>[]) =>
        appended.reduce<Parameters<typeof reduce>[2]>(
            (log, event) => ({ ...log, [event.id]: withGrantSnapshot(against, party, log, event) }),
            {},
        );
    const heldIn = (against: ReturnType<typeof keyed>, log: Parameters<typeof reduce>[2]) => {
        const { edgePoints, ap, obstacles } = reduce(against, party, log);
        const names = edgePoints.map(({ id, edgePoint }) => [id, edgePoint.name]);
        return {
            names,
            hiddenAp: ap.hidden,
            complete: Object.values(obstacles).filter(({ status }) => status === 'overcome').length,
        };
    };

    const oneGate = keyed([gate('gate', twoKeys, 'friend')]);

    it('grants nothing from the record of an event that no longer completes the obstacle', () => {
        const log = logOf(oneGate, set('e1', 1, 'a'), set('e2', 2, 'b'));
        expect(log.e2.granted).toHaveLength(1);
        expect(heldIn(oneGate, log)).toEqual({ names: [['e2-1', 'Friend']], hiddenAp: 1, complete: 1 });
        expect(heldIn(oneGate, undo(log, 'e1'))).toEqual({ names: [], hiddenAp: 0, complete: 0 });
    });

    it('grants once, from the design, when a later event with no record now completes the obstacle', () => {
        const log = logOf(oneGate, set('e1', 1, 'a'), set('e2', 2, 'b'), set('e3', 3, 'a'));
        expect(log.e3.granted).toBeUndefined();
        expect(heldIn(oneGate, undo(log, 'e1'))).toEqual({ names: [['e3-1', 'Friend']], hiddenAp: 1, complete: 1 });
    });

    it('comes back to exactly the state before the undo when the event is redone', () => {
        const log = logOf(oneGate, set('e1', 1, 'a'), set('e2', 2, 'b'), set('e3', 3, 'a'));
        const redone = { ...undo(log, 'e1'), e1: log.e1 };
        expect(reduce(oneGate, party, redone)).toEqual(reduce(oneGate, party, log));
    });

    it('grants once when two GMs complete the same obstacle, each without seeing the other', () => {
        const before = logOf(oneGate, set('e1', 1, 'a'));
        const [first, second] = ['e2', 'e3'].map((id) => withGrantSnapshot(oneGate, party, before, set(id, 2, 'b')));
        expect(second.granted).toHaveLength(1);
        const both = { ...before, e2: first, e3: second };
        expect(heldIn(oneGate, both)).toEqual({ names: [['e2-1', 'Friend']], hiddenAp: 1, complete: 1 });
    });

    const twoGates = keyed([gate('inner', twoKeys, 'pass'), gate('outer', flag('b'), 'friend')]);

    it('gives each grant that still fires its own Edge Point, not the first one of the record', () => {
        const log = logOf(twoGates, set('e1', 1, 'a'), set('e2', 2, 'b'));
        const both = {
            names: [
                ['e2-1', 'Pass'],
                ['e2-2', 'Friend'],
            ],
            hiddenAp: 1,
            complete: 2,
        };
        expect(heldIn(twoGates, log)).toEqual(both);
        expect(heldIn(twoGates, undo(log, 'e1'))).toEqual({ names: [['e2-2', 'Friend']], hiddenAp: 1, complete: 1 });
    });

    it('keeps each Edge Point with its grant when the design lists the obstacles the other way round', () => {
        const log = logOf(twoGates, set('e1', 1, 'a'), set('e2', 2, 'b'));
        const turned = keyed([gate('outer', flag('b'), 'friend'), gate('inner', twoKeys, 'pass')]);
        const both = {
            names: [
                ['e2-2', 'Friend'],
                ['e2-1', 'Pass'],
            ],
            hiddenAp: 1,
            complete: 2,
        };
        expect(heldIn(turned, log)).toEqual(both);
    });

    it('still grants what an obstacle gave when it is the design that took the grant away from it', () => {
        const log = logOf(twoGates, set('e1', 1, 'a'), set('e2', 2, 'b'));
        const noGift = { ...gate('inner', twoKeys, 'pass'), autoComplete: { when: twoKeys as never, effects: [] } };
        const bare = keyed([noGift, gate('outer', flag('b'), 'friend')]);
        expect(heldIn(bare, log).names).toEqual([
            ['e2-2', 'Friend'],
            ['e2-1', 'Pass'],
        ]);
    });

    // For a log that did not change, importing the design again must not change what its events hold.
    const noGate = keyed([]);
    const noGrant = keyed([
        { ...gate('gate', twoKeys, 'friend'), autoComplete: { when: twoKeys as never, effects: [] } },
    ]);

    it('holds one Edge Point for an obstacle that two events recorded, when the design loses the grant', () => {
        const first = logOf(oneGate, set('e1', 1, 'a'), set('e2', 2, 'b'));
        const again = set('e3', 3, 'a');
        const undone = undo(first, 'e1');
        const log: typeof undone = { ...undone, e3: withGrantSnapshot(oneGate, party, undone, again) };
        expect([log.e2.granted, log.e3.granted].map((record) => record?.[0].id)).toEqual(['e2-1', 'e3-1']);
        const held = { names: [['e3-1', 'Friend']], hiddenAp: 1 };
        expect(heldIn(oneGate, log)).toMatchObject(held);
        expect(heldIn(noGate, log)).toMatchObject(held);
        expect(heldIn(noGrant, log)).toMatchObject(held);
    });

    it('holds one Edge Point for two GMs who completed the same obstacle, when the design loses the grant', () => {
        const before = logOf(oneGate, set('e1', 1, 'a'));
        const [first, second] = ['e2', 'e3'].map((id) => withGrantSnapshot(oneGate, party, before, set(id, 2, 'b')));
        const log = { ...before, e2: first, e3: second };
        expect(heldIn(oneGate, log)).toMatchObject({ names: [['e2-1', 'Friend']], hiddenAp: 1 });
        // The later record stands in once the obstacle is gone, so the Edge Point is the same under another id.
        expect(heldIn(noGate, log)).toMatchObject({ names: [['e3-1', 'Friend']], hiddenAp: 1 });
    });

    it('keeps a grant that another grant of the same event set off, when the design loses the first one', () => {
        const door = gate('door', { kind: 'unspentEdgePoints', equals: 1 }, 'friend');
        const chained = keyed([gate('gate', flag('a'), 'pass'), door]);
        const log = logOf(chained, set('e1', 1, 'a'));
        const both = {
            names: [
                ['e1-1', 'Pass'],
                ['e1-2', 'Friend'],
            ],
            hiddenAp: 1,
            complete: 2,
        };
        expect(heldIn(chained, log)).toEqual(both);
        const bareGate = { ...gate('gate', flag('a'), 'pass'), autoComplete: { when: flag('a'), effects: [] } };
        expect(heldIn(keyed([bareGate, door]), log)).toEqual(both);
    });
});

describe('a record of a grant that fires once, recorded by an event that replay then declines', () => {
    // Two GMs do the same thing without seeing each other, and both events record the grant it brings about. Replay
    // gives the second nothing to do. Its record must not be the one that stands for the grant when the design
    // loses it, or the Edge Point the first one holds would vanish on import.
    const opened = { kind: 'flag' as const, flag: 'a' };
    const gift = { when: opened, effects: [grant('friend')] };
    const opening = { kind: 'setFlag' as const, flag: 'a', value: true };
    const withGate = (autoComplete: object | undefined) =>
        designOf({
            flags: [{ id: 'a', label: 'A' }],
            startOptions: [{ id: 'warned', label: 'Warned', setFlags: [{ flag: 'a' }] }],
            obstacles: autoComplete
                ? [
                      {
                          id: 'gate',
                          name: 'Gate',
                          scope: 'group',
                          ip: 1,
                          options: twoOptions(),
                          autoComplete: autoComplete as never,
                      },
                  ]
                : [],
            preparation: { extraDays: [{ id: 'day2', effects: [opening] }] },
            edgeLibrary: [{ id: 'friend', ...watched }],
        });
    const granting = withGate(gift);
    const held = (against: ReturnType<typeof withGate>, log: Parameters<typeof reduce>[2]) => {
        const { edgePoints, ap } = reduce(against, party, log);
        return { ids: edgePoints.map(({ id }) => id), hiddenAp: ap.hidden };
    };

    it.each([
        ['an extra day taken twice', (id: string, seq: number) => events.extraDayEvent(stamp(id, seq), 'day2')],
        ['a run started twice', (id: string, seq: number) => events.startEvent(stamp(id, seq), 'warned')],
    ])('keeps the Edge Point of the first event when the design loses the grant: %s', (_what, event) => {
        const [first, second] = [event('e1', 1), event('e2', 2)].map((one) =>
            withGrantSnapshot(granting, party, {}, one),
        );
        expect([first.granted, second.granted].map((record) => record?.[0].id)).toEqual(['e1-1', 'e2-1']);
        const log = { e1: first, e2: second };
        const once = { ids: ['e1-1'], hiddenAp: 1 };
        expect(held(granting, log)).toEqual(once);
        expect(held(withGate({ when: opened, effects: [] }), log)).toEqual(once);
        expect(held(withGate(undefined), log)).toEqual(once);
    });
});

describe('a record of grants and an event that no longer takes effect', () => {
    // A record must survive a change of the design. It must not outlive the event losing its effect in the log.
    const gift = { kind: 'grantEdgePoint' as const, edgePoint: 'pass' as never };
    const timed = designOf({
        awareness: {
            failAt: 20,
            floor: 'highestBandReached',
            bands: [
                { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
                { id: 'roused', name: 'Roused', thresholds: [{ id: 'roused-1', from: 3 }] },
            ],
        },
        clock: { enabled: false },
        timers: [{ id: 'bell', name: 'Bell', rounds: 1, effects: [gift] }],
        complications: [
            {
                id: 'patrol',
                name: 'Patrol',
                rollers: { kind: 'everyPc' },
                options: twoOptions(),
                results: { success: { effects: [gift] } },
            },
        ],
        preparation: { extraDays: [{ id: 'second-day', effects: [gift] }] },
        edgeLibrary: [
            { id: 'pass', ...pass },
            { id: 'friend', ...watched },
        ],
    });
    const append = (log: Parameters<typeof reduce>[2], event: Parameters<typeof withGrantSnapshot>[3]) => ({
        ...log,
        [event.id]: withGrantSnapshot(timed, party, log, event),
    });
    const heldIds = (log: Parameters<typeof reduce>[2]) => reduce(timed, party, log).edgePoints.map(({ id }) => id);
    const bellFired = { status: 'fired' as const, startedBy: 'e1' };

    it('grants nothing for a timer applied after the End round that fired it was undone', () => {
        let log = append({}, events.timerStartEvent(stamp('e1', 1), 'bell'));
        log = append(log, events.endRoundEvent(stamp('e2', 2)));
        log = append(log, events.timerEffectsAppliedEvent(stamp('e3', 3), 'bell', bellFired));
        expect(log.e3.granted).toHaveLength(1);
        expect(heldIds(log)).toEqual(['e3-1']);
        const undone = undo(log, 'e2');
        expect(heldIds(undone)).toEqual([]);
        expect(reduce(timed, party, undone).timers.bell).toMatchObject({ status: 'running', roundsLeft: 1 });
    });

    it('grants once when two GMs apply the same fired timer, each without seeing the other', () => {
        let log = append({}, events.timerStartEvent(stamp('e1', 1), 'bell'));
        log = append(log, events.endRoundEvent(stamp('e2', 2)));
        const first = withGrantSnapshot(
            timed,
            party,
            log,
            events.timerEffectsAppliedEvent(stamp('e3', 3), 'bell', bellFired),
        );
        const second = withGrantSnapshot(
            timed,
            party,
            log,
            events.timerEffectsAppliedEvent(stamp('e4', 3), 'bell', bellFired),
        );
        expect(second.granted).toHaveLength(1);
        expect(heldIds({ ...log, e3: first, e4: second })).toEqual(['e3-1']);
    });

    it('grants once for an extra day taken twice, and once for two results of the same PC', () => {
        const day = (id: string) =>
            withGrantSnapshot(timed, party, {}, events.extraDayEvent(stamp(id, 1), 'second-day'));
        expect(heldIds({ e1: day('e1'), e2: day('e2') })).toEqual(['e1-1']);

        const triggered = { e1: events.complicationTriggeredEvent(stamp('e1', 1), 'patrol') };
        const faced = (id: string) =>
            withGrantSnapshot(
                timed,
                party,
                triggered,
                events.complicationResolvedEvent(stamp(id, 2), {
                    complication: 'patrol',
                    degree: 'success',
                    pc: 'pc1',
                }),
            );
        expect(heldIds({ ...triggered, e2: faced('e2'), e3: faced('e3') })).toEqual(['e2-1']);
    });

    it('still grants from the record when the design no longer gives the event any effect at all', () => {
        let log = append({}, events.timerStartEvent(stamp('e1', 1), 'bell'));
        log = append(log, events.endRoundEvent(stamp('e2', 2)));
        log = append(log, events.timerEffectsAppliedEvent(stamp('e3', 3), 'bell', bellFired));
        const bare = designOf({ timers: [{ id: 'bell', name: 'Bell', rounds: 1 }] });
        expect(reduce(bare, party, log).edgePoints.map(({ id, edgePoint }) => [id, edgePoint.name])).toEqual([
            ['e3-1', 'Pass'],
        ]);
    });

    it('grants at the same moment as the effect did, so totals at the floor come out the same', () => {
        const leaky = { kind: 'grantEdgePoint' as const, edgePoint: 'friend' as never };
        const floored = designOf({
            awareness: {
                failAt: 20,
                floor: 'highestBandReached',
                bands: [
                    { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
                    { id: 'roused', name: 'Roused', thresholds: [{ id: 'roused-1', from: 3 }] },
                ],
                reasons: [
                    {
                        id: 'trade',
                        label: 'Trade',
                        effects: [{ kind: 'ap', amount: -2 }, leaky, { kind: 'ap', amount: -2 }],
                    },
                ],
            },
            edgeLibrary: [{ id: 'friend', ...watched }],
        });
        const before = { e1: events.adjustApEvent(stamp('e1', 1), 'visible', 4) };
        const plain = events.apReasonEvent(stamp('e2', 2), 'trade');
        const recorded = withGrantSnapshot(floored, party, before, plain);
        const fromDesign = reduce(floored, party, { ...before, e2: plain });
        const fromRecord = reduce(floored, party, { ...before, e2: recorded });
        expect(fromDesign.ap).toEqual({ visible: 2, hidden: 1, total: 3, floor: 3 });
        expect(fromRecord.ap).toEqual(fromDesign.ap);
        expect(fromRecord.log[1].changes).toEqual(fromDesign.log[1].changes);
    });
});
