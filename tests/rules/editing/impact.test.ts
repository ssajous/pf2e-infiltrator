import { describe, expect, it } from 'vitest';
import { impactOfEdit, runImpact } from '../../../src/rules/editing';
import type { Design } from '../../../src/rules/schema/design';
import type { Log } from '../../../src/rules/schema/run';
import { type Change, guarded } from './helpers';
import * as events from '../../../src/rules/events';
import { design as designOf, twoOptions } from '../helpers';
import { undo } from '../reducer/helpers';

const design = designOf({
    flags: [{ id: 'open', label: 'Open' }],
    obstacles: [
        { id: 'gate', name: 'Gate', scope: 'group', ip: 2, options: twoOptions() },
        { id: 'wall', name: 'Wall', scope: 'group', ip: 2, options: twoOptions() },
    ],
});
const stamp = (id: string, seq: number) => ({ id, seq, time: seq, user: 'gm' });
const log = {
    e1: events.resultEvent(stamp('e1', 1), { target: 'gate', degree: 'success', option: 'first' }),
    e2: events.resultEvent(stamp('e2', 2), { target: 'wall', degree: 'failure' }),
    e3: events.flagChangeEvent(stamp('e3', 3), 'open', true),
    e4: events.applyOptionEffectEvent(stamp('e4', 4), 'gate', 'second'),
};
const impactOf = (of: Design, change: Change, log: Log) => impactOfEdit(of, guarded(change), log);
const obstacle = { expected: ['obstacle', 'complication'], id: 'gate' };
const quiet = { orphaned: [], forgottenOptions: [], orphanedIfRedone: [] };

describe('what a running run would lose by an edit', () => {
    it('is nothing for an edit that takes away no id the log names', () => {
        expect(impactOf(design, { kind: 'set', path: 'obstacles.gate.name', value: 'Main Gate' }, log)).toEqual(quiet);
        expect(impactOf(design, { kind: 'add', path: 'obstacles', text: 'Roof' }, log)).toEqual(quiet);
    });

    it('is every event that names a deleted element, which would be orphaned', () => {
        const impact = impactOf(design, { kind: 'remove', path: 'obstacles.gate' }, log);
        expect(impact.orphaned).toEqual([
            { event: 'e1', missing: obstacle },
            { event: 'e4', missing: { expected: ['obstacle'], id: 'gate', option: 'second' } },
        ]);
    });

    it('is the same for a rename: the log names the old id and is never rewritten', () => {
        const impact = impactOf(design, { kind: 'rename', path: 'obstacles.gate', id: 'main-gate' }, log);
        expect(impact.orphaned.map(({ event }) => event)).toEqual(['e1', 'e4']);
        expect(impactOf(design, { kind: 'rename', path: 'flags.open', id: 'opened' }, log).orphaned).toEqual([
            { event: 'e3', missing: { expected: ['flag'], id: 'open' } },
        ]);
    });

    it('tells an orphaned event from a result that only forgets which option it was on', () => {
        const impact = impactOf(design, { kind: 'rename', path: 'obstacles.gate.options.first', id: 'front' }, log);
        expect(impact).toEqual({ ...quiet, forgottenOptions: [{ event: 'e1', element: 'gate', option: 'first' }] });
        const removed = impactOf(design, { kind: 'remove', path: 'obstacles.gate.options.second' }, log);
        expect(removed.orphaned.map(({ event }) => event)).toEqual(['e4']);
    });

    it('leaves out events that are undone, and events that were orphans already', () => {
        const impact = impactOf(design, { kind: 'remove', path: 'obstacles.gate' }, undo(log, 'e1'));
        expect(impact.orphaned.map(({ event }) => event)).toEqual(['e4']);
        // An undone event costs nothing now, but a redo after the edit would bring it back as an orphan.
        expect(impact.orphanedIfRedone).toEqual([{ event: 'e1', missing: obstacle }]);
        const stale = { ...log, e5: events.flagChangeEvent(stamp('e5', 5), 'gone', true) };
        expect(
            impactOf(design, { kind: 'remove', path: 'flags.open' }, stale).orphaned.map(({ event }) => event),
        ).toEqual(['e3']);
    });

    it('is nothing for an edit that is refused, and compares any two designs', () => {
        expect(impactOf(design, { kind: 'remove', path: 'nowhere' }, log)).toEqual({
            orphaned: [],
            forgottenOptions: [],
            orphanedIfRedone: [],
        });
        expect(runImpact(design, designOf({}), log).orphaned).toHaveLength(4);
    });
});
