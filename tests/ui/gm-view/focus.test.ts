import { describe, expect, it } from 'vitest';
import {
    type FocusKey,
    focusAfterResolve,
    focusGroups,
    focusKeyText,
    initialFocus,
    isWaiting,
    moveFocus,
    parseFocusKey,
    resolveFocus,
    settleFocus,
} from '../../../src/ui/gm-view/models/focus';
import { CORE_RESULTS } from '../../../src/rules/core-results';
import {
    adjustAp,
    adjustIp,
    complicationDismissed,
    complicationTriggered,
    edgePointGrant,
    edgePointSpend,
    improvisedCheck,
    improvisedCheckRemoved,
    markObjectiveComplete,
    result,
    start,
} from '../../rules/reducer/helpers';
import { libraryEdgePoint } from '../../../src/ui/gm-view/models/edge-points';
import { example, inputOf, run } from './helpers';

const none = new Set<string>();
const log: FocusKey = { kind: 'log' };
const idsOf = (state: ReturnType<typeof run>, toggles = none) =>
    focusGroups(inputOf(state), log, toggles).map(({ id }) => id);

describe('focusGroups', () => {
    it('orders the groups, leaving out an empty Needs you', () => {
        const quiet = run(start('quiet-night'));
        expect(idsOf(quiet)).toEqual([
            ...example.objectives.map(({ id }) => `objective:${id}`),
            'opportunities',
            'complications',
            'improvised',
            'run',
        ]);
    });

    it('puts Needs you first when a complication waits, attention items before orphans', () => {
        const state = run(start('quiet-night'), adjustAp('visible', 7));
        const groups = focusGroups(inputOf(state), log, none);
        expect(groups[0]).toMatchObject({ id: 'needs', count: 2 });
        expect(groups[0].rows.map(({ key }) => key)).toEqual([
            'complication:curious-porter',
            'complication:lamps-relit',
        ]);
    });

    it('lists a waiting complication in Needs you and in Complications', () => {
        const state = run(start('quiet-night'), complicationTriggered('curious-porter', 'pc2'));
        const groups = focusGroups(inputOf(state), log, none);
        const complications = groups.find(({ id }) => id === 'complications')!;
        expect(complications.rows).toHaveLength(example.complications.length);
        expect(complications.rows.find(({ id }) => id === 'curious-porter')?.status).toBe('waiting');
        expect(groups[0].rows[0].key).toBe('complication:curious-porter');
    });

    it('heads each objective in design order with its obstacles in order', () => {
        const groups = focusGroups(inputOf(run(start('quiet-night'))), log, none).filter(({ heading }) => heading);
        expect(groups.map(({ heading }) => heading?.id)).toEqual(example.objectives.map(({ id }) => id));
        expect(groups[0].rows.map(({ id }) => id)).toEqual(example.objectives[0].obstacles);
    });

    it('collapses a complete objective until a toggle expands it', () => {
        const first = example.objectives[0].id;
        const state = run(start('quiet-night'), markObjectiveComplete(first));
        const find = (toggles: Set<string>) =>
            focusGroups(inputOf(state), log, toggles).find(({ id }) => id === `objective:${first}`)!;
        expect(find(none)).toMatchObject({ collapsed: true, rows: [] });
        expect(find(new Set([`objective:${first}`]))).toMatchObject({ collapsed: false });
        expect(find(new Set([`objective:${first}`])).rows).not.toHaveLength(0);
    });

    it('lets a toggle collapse an open objective', () => {
        const first = example.objectives[0].id;
        const group = focusGroups(inputOf(run(start('quiet-night'))), log, new Set([`objective:${first}`])).find(
            ({ id }) => id === `objective:${first}`,
        )!;
        expect(group).toMatchObject({ collapsed: true, rows: [] });
        expect(group.heading?.name).toBe(example.objectives[0].name);
    });

    it('lists improvised checks that are not removed, with the add button', () => {
        const check = (id: string) => improvisedCheck({ check: id, name: id, effects: structuredClone(CORE_RESULTS) });
        const state = run(start('quiet-night'), check('a'), check('b'), improvisedCheckRemoved('a'));
        const group = focusGroups(inputOf(state), log, none).find(({ id }) => id === 'improvised')!;
        expect(group.adds).toBe('newImprovisedCheck');
        expect(group.rows.map(({ key }) => key)).toEqual(['improvised:b']);
    });

    it('counts on the Edge Points row only the ones still held, not those spent', () => {
        const dockPass = libraryEdgePoint({ design: example }, 'dock-pass')!;
        const grant = () => edgePointGrant(dockPass, 'dock-pass', 'pc1');
        // The grants are e2 and e3; spending e2 leaves one held.
        const state = run(start('quiet-night'), grant(), grant(), edgePointSpend('e2'));
        const row = focusGroups(inputOf(state), log, none)
            .at(-1)!
            .rows.find(({ kind }) => kind === 'edgePoints');
        expect(state.edgePoints).toHaveLength(2);
        expect(row?.detail.held).toBe(1);
    });

    it('ends with the run rows and marks the focused one', () => {
        const groups = focusGroups(inputOf(run(start('quiet-night'))), log, none);
        const rows = groups.at(-1)!.rows;
        expect(rows.map(({ kind }) => kind)).toEqual([
            'awareness',
            'edgePoints',
            'timers',
            'flags',
            'shown',
            'designCheck',
            'log',
        ]);
        expect(rows.filter(({ current }) => current).map(({ key }) => key)).toEqual(['log']);
    });
});

describe('initialFocus and resolveFocus', () => {
    it('starts on the waiting complication', () => {
        const state = run(start('quiet-night'), complicationTriggered('curious-porter', 'pc2'));
        expect(initialFocus(inputOf(state))).toEqual({ kind: 'complication', id: 'curious-porter' });
    });

    it('without a waiting item starts on the first open obstacle of the first incomplete objective', () => {
        const state = run(start('quiet-night'));
        const [first] = example.objectives;
        const open = focusGroups(inputOf(state), log, none).find(({ id }) => id === `objective:${first.id}`)!.rows[0];
        expect(open.status).toBe('open');
        expect(initialFocus(inputOf(state))).toEqual({ kind: 'obstacle', id: open.id });
    });

    it('skips a complete objective', () => {
        const [first, second] = example.objectives;
        const state = run(start('quiet-night'), markObjectiveComplete(first.id));
        const key = initialFocus(inputOf(state));
        expect(key.kind).toBe('obstacle');
        expect(second.obstacles).toContain(key.id);
    });

    it('falls back to the log when every objective is complete', () => {
        const state = run(start('quiet-night'), ...example.objectives.map(({ id }) => markObjectiveComplete(id)));
        expect(initialFocus(inputOf(state))).toEqual(log);
    });

    it('reports a focused obstacle the design lost as lost', () => {
        const input = inputOf(run(start('quiet-night')));
        const resolved = resolveFocus(input, { kind: 'obstacle', id: 'gone' });
        expect(resolved).toEqual({ key: initialFocus(input), lost: true });
    });

    it('does not report lost when nothing was wanted', () => {
        const input = inputOf(run(start('quiet-night')));
        expect(resolveFocus(input, undefined)).toEqual({ key: initialFocus(input), lost: false });
    });

    it('keeps a focused obstacle when a complication starts waiting', () => {
        const wanted: FocusKey = { kind: 'obstacle', id: 'wharf-door' };
        const state = run(start('quiet-night'), adjustAp('visible', 7), result('wharf-door', 'success'));
        expect(resolveFocus(inputOf(state), wanted)).toEqual({ key: wanted, lost: false });
    });

    it('keeps an objective heading and a run pane', () => {
        const input = inputOf(run(start('quiet-night')));
        for (const key of [{ kind: 'objective', id: example.objectives[0].id }, log] as FocusKey[]) {
            expect(resolveFocus(input, key)).toEqual({ key, lost: false });
        }
    });
});

describe('focusAfterResolve', () => {
    it('moves to the next waiting item', () => {
        const state = run(start('quiet-night'), adjustAp('visible', 7));
        expect(focusAfterResolve(inputOf(state), { kind: 'obstacle', id: 'wharf-door' })).toEqual({
            kind: 'complication',
            id: 'curious-porter',
        });
    });

    it('returns to the previous focus when nothing waits', () => {
        const previous: FocusKey = { kind: 'obstacle', id: 'roof-skylight' };
        expect(focusAfterResolve(inputOf(run(start('quiet-night'))), previous)).toEqual(previous);
    });

    it('starts over when nothing waits and the previous item is gone or unknown', () => {
        const input = inputOf(run(start('quiet-night')));
        expect(focusAfterResolve(input, { kind: 'obstacle', id: 'gone' })).toEqual(initialFocus(input));
        expect(focusAfterResolve(input, undefined)).toEqual(initialFocus(input));
    });
});

describe('parseFocusKey', () => {
    const keys: FocusKey[] = [
        { kind: 'complication', id: 'a' },
        { kind: 'timer', id: 'a' },
        { kind: 'orphan', id: 'e1' },
        { kind: 'objective', id: 'a' },
        { kind: 'obstacle', id: 'a' },
        { kind: 'opportunity', id: 'a' },
        { kind: 'improvised', id: 'a' },
        ...(['awareness', 'edgePoints', 'timers', 'flags', 'shown', 'designCheck', 'log'] as const).map(
            (kind): FocusKey => ({ kind }),
        ),
    ];

    it.each(keys)('round trips %o', (key) => {
        expect(parseFocusKey(focusKeyText(key))).toEqual(key);
    });

    it('rejects an unknown kind, a missing or surplus id', () => {
        for (const text of ['', 'nonsense', 'nonsense:a', 'obstacle', 'obstacle:', 'log:a']) {
            expect(parseFocusKey(text)).toBeUndefined();
        }
    });
});

describe('isWaiting', () => {
    it('is true for a Needs you item only', () => {
        const input = inputOf(run(start('quiet-night'), complicationTriggered('curious-porter', 'pc2')));
        expect(isWaiting(input, { kind: 'complication', id: 'curious-porter' })).toBe(true);
        expect(isWaiting(input, { kind: 'complication', id: 'roll-call' })).toBe(false);
        expect(isWaiting(input, { kind: 'obstacle', id: 'wharf-door' })).toBe(false);
        expect(isWaiting(input, log)).toBe(false);
    });
});

describe('settleFocus and moveFocus', () => {
    const porter: FocusKey = { kind: 'complication', id: 'curious-porter' };
    const lamps: FocusKey = { kind: 'complication', id: 'lamps-relit' };
    const door: FocusKey = { kind: 'obstacle', id: 'wharf-door' };
    const twoWait = inputOf(run(start('quiet-night'), adjustAp('visible', 7)));

    it('starts on the rules pick and then keeps it while something new waits', () => {
        const first = settleFocus(inputOf(run(start('quiet-night'))), {});
        expect(first.focused).toEqual(door);
        expect(settleFocus(twoWait, first).focused).toEqual(door);
    });

    it('keeps a lost focus, so the pane can say so', () => {
        const gone: FocusKey = { kind: 'obstacle', id: 'gone' };
        expect(settleFocus(twoWait, { focused: gone }).focused).toEqual(gone);
    });

    it('remembers the item before the Needs you items the GM opened, and clears a resolve in progress', () => {
        const onDoor = { focused: door };
        const onPorter = moveFocus(twoWait, onDoor, porter);
        expect(onPorter).toEqual({ focused: porter, beforeNeeds: door });
        const onLamps = moveFocus(twoWait, { ...onPorter, resolvedFromFocus: porter }, lamps);
        expect(onLamps).toEqual({ focused: lamps, beforeNeeds: door });
    });

    it('waits while the resolved item still waits, then moves to the next one', () => {
        const memory = { focused: porter, resolvedFromFocus: porter, beforeNeeds: door };
        expect(settleFocus(twoWait, memory)).toEqual(memory);
        const porterDone = inputOf(
            run(start('quiet-night'), adjustAp('visible', 7), complicationDismissed('curious-porter', 'e2')),
        );
        expect(settleFocus(porterDone, memory)).toEqual({ focused: lamps, beforeNeeds: door });
    });

    it('moves on when an IP change meets the need of a waiting complication', () => {
        const pick: FocusKey = { kind: 'complication', id: 'snapped-pick' };
        const steps = [start('quiet-night'), complicationTriggered('curious-porter', 'pc2')];
        const pickWaits = inputOf(run(...steps, result('strongroom-door', 'criticalFailure')));
        expect(isWaiting(pickWaits, pick)).toBe(true);
        const memory = { focused: pick, resolvedFromFocus: pick, beforeNeeds: door };
        expect(settleFocus(pickWaits, memory)).toEqual(memory);
        const met = inputOf(
            run(
                ...steps,
                result('strongroom-door', 'criticalFailure'),
                adjustIp({ obstacle: 'snapped-pick', amount: 1 }),
            ),
        );
        expect(isWaiting(met, pick)).toBe(false);
        expect(settleFocus(met, memory)).toEqual({ focused: porter, beforeNeeds: door });
    });

    it('after the GM removes the focused improvised check, goes back to the item before it once it is gone', () => {
        const bribe: FocusKey = { kind: 'improvised', id: 'bribe' };
        const define = improvisedCheck({ check: 'bribe', name: 'Bribe', effects: structuredClone(CORE_RESULTS) });
        const memory = { focused: bribe, removedFromFocus: bribe, beforeNeeds: door };
        // Until the removal lands (or when Foundry refused it), the check is still there, and so is the focus.
        expect(settleFocus(inputOf(run(start('quiet-night'), define)), memory)).toEqual(memory);
        // Gone: back to the item before it, even when something now waits; with none, the rules' pick.
        const removed = inputOf(
            run(start('quiet-night'), define, adjustAp('visible', 7), improvisedCheckRemoved('bribe')),
        );
        expect(settleFocus(removed, memory)).toEqual({ focused: door, beforeNeeds: door });
        expect(settleFocus(removed, { focused: bribe, removedFromFocus: bribe })).toEqual({
            focused: initialFocus(removed),
        });
    });

    it('goes back to the item before the Needs you items once nothing waits', () => {
        const memory = { focused: porter, resolvedFromFocus: porter, beforeNeeds: door };
        expect(settleFocus(inputOf(run(start('quiet-night'))), memory)).toEqual({ focused: door, beforeNeeds: door });
    });
});
