import { describe, expect, it } from 'vitest';
import { checkDesign } from '../../../src/rules/checker';
import { reduce } from '../../../src/rules/reducer';
import {
    type Edit,
    applyEdit,
    blankDesign,
    describeDesignFields,
    elementPath,
    formAt,
    pointerChoices,
} from '../../../src/rules/editing';
import { type Design, parseDesign } from '../../../src/rules/schema/design';
import { design as designOf, optionInput, twoOptions } from '../helpers';
import { edit, edited, exampleDesign, refusal } from './helpers';

const blank = blankDesign();
const example = exampleDesign();
const add = (path: string, text?: string, as?: string) => ({ kind: 'add' as const, path, text, as });
const set = (path: string, value: unknown) => ({ kind: 'set' as const, path, value });

describe('the description every caller is handed', () => {
    it('cannot be changed by any of them', () => {
        const { root, definitions } = describeDesignFields();
        expect(Object.isFrozen(root)).toBe(true);
        expect(Object.isFrozen(definitions.Effect)).toBe(true);
        expect(root.control === 'group' && Object.isFrozen(root.fields.obstacles)).toBe(true);
        expect(() => Object.assign(root, { label: 'x' })).toThrow();
    });
});

describe('blankDesign', () => {
    it('is the smallest design that parses, with every default filled in and nothing for the checker to say', () => {
        expect(parseDesign(blank)).toEqual({ ok: true, design: blank });
        expect(blank.obstacles).toEqual([]);
        expect(checkDesign(blank)).toEqual([]);
    });
});

describe('an edit', () => {
    it('leaves the design it was given as it was', () => {
        const before = structuredClone(example);
        for (const change of [
            set('obstacles.counting-floor.name', 'The Floor'),
            add('obstacles', 'Vault'),
            { kind: 'remove' as const, path: 'obstacles.counting-floor' },
            { kind: 'duplicate' as const, path: 'obstacles.counting-floor' },
            { kind: 'move' as const, path: 'obstacles.counting-floor', to: 0 },
            { kind: 'rename' as const, path: 'obstacles.counting-floor', id: 'floor' },
        ]) {
            expect(edit(example, change).ok).toBe(true);
        }
        expect(example).toEqual(before);
    });

    it('says where its subject is afterwards and which top-level fields it changed', () => {
        const result = edit(example, set('awareness.failAt', 30));
        expect(result).toMatchObject({ ok: true, path: 'awareness.failAt', changed: ['awareness'] });
    });

    it('is refused at a path the design does not have, with the path it was given', () => {
        for (const path of ['nowhere', 'obstacles.no-such', 'obstacles.counting-floor.options.9', 'round.more']) {
            expect(refusal(example, set(path, 1))).toEqual([
                { path: [], code: 'unknownPath', data: { path }, field: path },
            ]);
        }
    });
});

// A path is text from a page. A name that every object answers to must not pass for a field.
describe.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])('a path through %s', (name) => {
    const paths = [
        name,
        `obstacles.counting-floor.${name}`,
        `obstacles.counting-floor.results.${name}`,
        `clock.${name}`,
    ];

    it.each(paths)('leads nowhere: %s', (path) => {
        expect(refusal(example, set(path, {}))).toMatchObject([{ code: 'unknownPath', field: path }]);
        expect(refusal(example, { kind: 'remove', path })).toMatchObject([{ code: 'unknownPath' }]);
        expect(refusal(example, add(path))).toMatchObject([{ code: 'unknownPath' }]);
        expect(formAt(example, path)).toBeUndefined();
        expect(pointerChoices(example, path)).toEqual([]);
    });
});

describe('a design in which two elements of a list have the same id', () => {
    const gate = (name: string) => ({ id: 'gate', name, scope: 'group' as const, ip: 1, options: twoOptions() });
    const twice = designOf({ obstacles: [gate('First'), gate('Second'), { ...gate('Third'), id: 'wall' }] });
    const paths = (design: typeof twice) => {
        const obstacles = formAt(design, 'obstacles');
        return obstacles?.control === 'list' ? obstacles.items.map(({ path }) => path) : [];
    };

    it('names each of the two by its position, so that no two items have one path', () => {
        expect(paths(twice)).toEqual(['obstacles.#0', 'obstacles.#1', 'obstacles.wall']);
        expect(formAt(twice, 'obstacles.gate')).toBeUndefined();
        expect(refusal(twice, set('obstacles.gate.name', 'x'))).toMatchObject([{ code: 'unknownPath' }]);
        expect(elementPath(twice, 'wall')).toBe('obstacles.wall');
    });

    it('edits the one that the path names, and can be repaired by renaming it', () => {
        expect(edited(twice, set('obstacles.#1.name', 'Changed')).obstacles.map(({ name }) => name)).toEqual([
            'First',
            'Changed',
            'Third',
        ]);
        expect(edited(twice, { kind: 'remove', path: 'obstacles.#1' }).obstacles.map(({ name }) => name)).toEqual([
            'First',
            'Third',
        ]);
        const copied = edit(twice, { kind: 'duplicate', path: 'obstacles.#1' });
        expect(copied.ok && copied.design.obstacles.map(({ id, name }) => [id, name])[2]).toEqual(['gate-2', 'Second']);
        const repaired = edit(twice, { kind: 'rename', path: 'obstacles.#1', id: 'back-gate' });
        expect(repaired).toMatchObject({ ok: true, path: 'obstacles.back-gate' });
        expect(repaired.ok && paths(repaired.design)).toEqual([
            'obstacles.gate',
            'obstacles.back-gate',
            'obstacles.wall',
        ]);
    });

    it('leaves the pointers at an id with the element that keeps it, when one of two is renamed', () => {
        const listed = designOf({
            objectives: [{ id: 'in', name: 'In', obstacles: ['gate'] }],
            obstacles: [gate('First'), gate('Second')],
        });
        for (const path of ['obstacles.#0', 'obstacles.#1']) {
            const repaired = edited(listed, { kind: 'rename', path, id: 'back-gate' });
            expect(repaired.objectives[0].obstacles).toEqual(['gate']);
            expect(checkDesign(repaired).map(({ code }) => code)).not.toContain('duplicateId');
        }
        const options = [optionInput('pick'), optionInput('pick'), optionInput('force')];
        const waits = { kind: 'successOnOption' as const, element: 'door', option: 'pick' };
        const door = designOf({ obstacles: [{ ...gate('Door'), id: 'door', options, closedWhen: waits }] });
        const fixed = edited(door, { kind: 'rename', path: 'obstacles.door.options.#1', id: 'jimmy' });
        expect(fixed.obstacles[0].options.map(({ id }) => id)).toEqual(['pick', 'jimmy', 'force']);
        expect(fixed.obstacles[0].closedWhen).toEqual(waits);
    });

    it('takes the pointers along when the other element with the id is of a kind they cannot mean', () => {
        const opened = { when: { kind: 'flag' as const, flag: 'x' }, effects: [] };
        const mixed = designOf({
            flags: [{ id: 'x', label: 'X' }],
            objectives: [{ id: 'in', name: 'In', obstacles: ['x'] }],
            obstacles: [{ ...gate('Gate'), id: 'x', autoComplete: opened }],
        });
        const obstacle = edited(mixed, { kind: 'rename', path: 'obstacles.x', id: 'gate' });
        expect(obstacle.objectives[0].obstacles).toEqual(['gate']);
        expect(obstacle.obstacles[0].autoComplete?.when).toEqual({ kind: 'flag', flag: 'x', value: true });
        expect(checkDesign(obstacle)).toEqual([]);
        const flag = edited(mixed, { kind: 'rename', path: 'flags.x', id: 'opened' });
        expect(flag.obstacles[0].autoComplete?.when).toEqual({ kind: 'flag', flag: 'opened', value: true });
        expect(flag.objectives[0].obstacles).toEqual(['x']);
        expect(checkDesign(flag)).toEqual([]);
    });

    it('renames an option for the pointers that mean its element, and leaves those that mean another', () => {
        const fumbled = { kind: 'criticalFailure' as const, obstacle: 'x', option: 'a' };
        const waits = { kind: 'successOnOption' as const, element: 'x', option: 'a' };
        const both = designOf({
            objectives: [{ id: 'in', name: 'In', obstacles: [], autoComplete: waits }],
            obstacles: [{ ...gate('X'), id: 'x', options: [optionInput('a'), optionInput('b')] }],
            complications: [{ id: 'x', name: 'X', options: [optionInput('a')], triggers: [fumbled] }],
        });
        // The complication's option: the trigger means the obstacle's, and the condition may still mean the obstacle's.
        const complication = edited(both, { kind: 'rename', path: 'complications.x.options.a', id: 'c' });
        expect(complication.complications[0].triggers[0]).toEqual(fumbled);
        expect(complication.objectives[0].autoComplete).toEqual(waits);
        expect(checkDesign(complication).filter(({ code }) => code.startsWith('unknown'))).toEqual([]);
        // The obstacle's option: the trigger can only mean it, and the condition may still mean the complication's.
        const obstacle = edited(both, { kind: 'rename', path: 'obstacles.x.options.a', id: 'c' });
        expect(obstacle.complications[0].triggers[0]).toEqual({ ...fumbled, option: 'c' });
        expect(obstacle.objectives[0].autoComplete).toEqual(waits);
        expect(checkDesign(obstacle).filter(({ code }) => code.startsWith('unknown'))).toEqual([]);
    });

    it('takes a pointer narrowed to an option along with the element that has that option', () => {
        const waits = (option: string) => ({ kind: 'successOnOption' as const, element: 'x', option });
        const both = (option: string) =>
            designOf({
                objectives: [{ id: 'in', name: 'In', obstacles: [], autoComplete: waits(option) }],
                obstacles: [{ ...gate('X'), id: 'x', options: [optionInput('a'), optionInput('b')] }],
                complications: [{ id: 'x', name: 'X', options: [optionInput('c')] }],
            });
        const unknown = (design: Design) => checkDesign(design).filter(({ code }) => code.startsWith('unknown'));
        // Only the obstacle has option `a`, so the pointer meant the obstacle and follows it.
        const obstacle = edited(both('a'), { kind: 'rename', path: 'obstacles.x', id: 'y' });
        expect(obstacle.objectives[0].autoComplete).toEqual({ ...waits('a'), element: 'y' });
        expect(unknown(obstacle)).toEqual([]);
        // Only the complication has option `c`, so that pointer follows the complication.
        const complication = edited(both('c'), { kind: 'rename', path: 'complications.x', id: 'y' });
        expect(complication.objectives[0].autoComplete).toEqual({ ...waits('c'), element: 'y' });
        expect(unknown(complication)).toEqual([]);
        // And each stays put when it is the other element that is renamed.
        expect(
            edited(both('a'), { kind: 'rename', path: 'complications.x', id: 'y' }).objectives[0].autoComplete,
        ).toEqual(waits('a'));
        expect(edited(both('c'), { kind: 'rename', path: 'obstacles.x', id: 'y' }).objectives[0].autoComplete).toEqual(
            waits('c'),
        );
    });

    it('gives an item one path only: a position does not name an item that its id names', () => {
        expect(refusal(twice, set('obstacles.#2.name', 'Wall'))).toMatchObject([{ code: 'unknownPath' }]);
        expect(refusal(twice, set('obstacles.#3.name', 'x'))).toMatchObject([{ code: 'unknownPath' }]);
        expect(formAt(example, 'obstacles.#0')).toBeUndefined();
    });
});

describe('an edit made from a form that the design has moved on from', () => {
    const effects = [1, 2, 3].map((amount) => ({ kind: 'ap' as const, amount }));
    const timed = designOf({ timers: [{ id: 'bell', name: 'Bell', rounds: 1, effects }] });
    const seenAt = (design: Design, path: string) => formAt(design, path)?.seen ?? '';

    it('is refused as stale when another item now sits at the position its path counts to', () => {
        const held = {
            ...set('timers.bell.effects.1.amount', 20),
            seen: seenAt(timed, 'timers.bell.effects.1.amount'),
        };
        const moved = edited(timed, { kind: 'remove', path: 'timers.bell.effects.0' });
        expect(refusal(moved, held)).toEqual([
            {
                path: [],
                code: 'stale',
                data: { path: 'timers.bell.effects.1.amount' },
                field: 'timers.bell.effects.1.amount',
            },
        ]);
        expect(edited(timed, held).timers[0].effects).toMatchObject([{ amount: 1 }, { amount: 20 }, { amount: 3 }]);
    });

    it('is refused as stale by the item at the position, even when the value it sets reads the same there', () => {
        const alike = [
            { kind: 'ap' as const, amount: 1 },
            { kind: 'ap' as const, amount: 2 },
            { kind: 'ap' as const, amount: 2, pool: 'hidden' as const },
        ];
        const before = designOf({ timers: [{ id: 'bell', name: 'Bell', rounds: 1, effects: alike }] });
        const held = {
            ...set('timers.bell.effects.1.amount', 9),
            seen: seenAt(before, 'timers.bell.effects.1.amount'),
        };
        const moved = edited(before, { kind: 'remove', path: 'timers.bell.effects.0' });
        expect(refusal(moved, held)).toMatchObject([{ code: 'stale' }]);
    });

    it('is refused as stale when the value it sets has been changed meanwhile, and for every kind of edit', () => {
        const seen = seenAt(timed, 'timers.bell');
        const renamed = edited(timed, set('timers.bell.name', 'Gong'));
        for (const change of [
            { kind: 'remove' as const, path: 'timers.bell', seen },
            { kind: 'duplicate' as const, path: 'timers.bell', seen },
            { kind: 'move' as const, path: 'timers.bell', to: 0, seen: seenAt(timed, 'timers') },
            { kind: 'rename' as const, path: 'timers.bell', id: 'gong', seen },
        ]) {
            expect(refusal(renamed, change)).toMatchObject([{ code: 'stale' }]);
            expect(edit(timed, change).ok).toBe(true);
        }
        const name = { ...set('timers.bell.name', 'Chime'), seen: seenAt(timed, 'timers.bell.name') };
        expect(refusal(renamed, name)).toMatchObject([{ code: 'stale' }]);
    });

    it('is refused as stale for an add and for a switch too', () => {
        const list = { ...add('timers.bell.effects'), seen: seenAt(timed, 'timers.bell.effects') };
        const kind = { kind: 'switch' as const, path: 'timers.bell.effects.0', to: 'jumpToNextBand' };
        const switching = { ...kind, seen: seenAt(timed, 'timers.bell.effects.0') };
        const changed = edited(timed, set('timers.bell.effects.0.amount', 7));
        expect(refusal(changed, list)).toMatchObject([{ code: 'stale' }]);
        expect(refusal(changed, switching)).toMatchObject([{ code: 'stale' }]);
        expect(edited(timed, list).timers[0].effects).toHaveLength(4);
        expect(edited(timed, switching).timers[0].effects[0]).toEqual({ kind: 'jumpToNextBand' });
    });

    it('checks a move against the whole list, since where the item lands depends on all of it', () => {
        const flags = edited(blank, add('flags', 'A'), add('flags', 'B'), add('flags', 'C'));
        const toEnd = { kind: 'move' as const, path: 'flags.a', to: 2, seen: seenAt(flags, 'flags') };
        expect(edited(flags, toEnd).flags.map(({ id }) => id)).toEqual(['b', 'c', 'a']);
        const longer = edited(flags, add('flags', 'D'));
        expect(refusal(longer, toEnd)).toMatchObject([{ code: 'stale', field: 'flags.a' }]);
        const ofItem = { ...toEnd, seen: seenAt(flags, 'flags.a') };
        expect(refusal(flags, ofItem)).toMatchObject([{ code: 'stale' }]);
    });

    it('is made when what it was made from is still there, whatever else has changed', () => {
        const held = { ...set('timers.bell.name', 'Chime'), seen: seenAt(timed, 'timers.bell.name') };
        const elsewhere = edited(timed, add('flags', 'Flag'), set('timers.bell.rounds', 4));
        expect(edited(elsewhere, held).timers[0]).toMatchObject({ name: 'Chime', rounds: 4 });
    });

    it('is refused when it says neither what it saw nor that it looked at nothing, as a macro could', () => {
        const bare = { kind: 'set', path: 'timers.bell.name', value: 'Chime' } as unknown as Edit;
        expect(applyEdit(timed, bare)).toEqual({
            ok: false,
            errors: [{ path: [], code: 'unguarded', data: {}, field: 'timers.bell.name' }],
        });
        expect(applyEdit(timed, { ...bare, whateverIsThere: false } as unknown as Edit).ok).toBe(false);
        expect(applyEdit(timed, { ...bare, seen: 5 } as unknown as Edit).ok).toBe(false);
        expect(applyEdit(timed, { ...bare, whateverIsThere: true } as Edit).ok).toBe(true);
    });

    it('is refused, and does not throw, when it is no edit at all', () => {
        const odd = (edit: object) =>
            applyEdit(timed, { whateverIsThere: true, path: 'timers.bell', ...edit } as unknown as Edit);
        for (const kind of ['toString', 'constructor', 'nonsense', undefined, 7]) {
            expect(odd({ kind })).toMatchObject({ ok: false, errors: [{ code: 'unknownEdit', field: 'timers.bell' }] });
        }
        for (const path of [undefined, null, 7, { length: 1 }]) {
            expect(odd({ kind: 'remove', path })).toMatchObject({ ok: false, errors: [{ code: 'unknownPath' }] });
        }
        expect(applyEdit(timed, undefined as unknown as Edit)).toMatchObject({
            ok: false,
            errors: [{ code: 'unknownEdit' }],
        });
    });

    it('is made on whatever the path leads to when it says nothing of what it saw', () => {
        const moved = edited(timed, { kind: 'remove', path: 'timers.bell.effects.0' });
        expect(edited(moved, set('timers.bell.effects.1.amount', 20)).timers[0].effects).toMatchObject([
            { amount: 2 },
            { amount: 20 },
        ]);
    });
});

describe('set', () => {
    it('sets a single value only: a whole element, list or group is refused', () => {
        const whole = { ...example.obstacles[0], id: example.obstacles[1].id };
        for (const [path, value] of [
            ['obstacles.counting-floor', whole],
            ['obstacles', [whole]],
            ['clock', { enabled: false }],
            ['obstacles.counting-floor.results', {}],
            ['', example],
        ] as const) {
            expect(refusal(example, set(path, value))).toMatchObject([{ code: 'notASingleValue', field: path }]);
        }
    });

    it.each([[5], [null], [undefined], [true], [{ id: 'x' }]])(
        'leaves an id that is not text to the parser: %j',
        (value) => {
            const errors = refusal(example, set('obstacles.counting-floor.id', value));
            const position = example.obstacles.findIndex(({ id }) => id === 'counting-floor');
            expect(errors).toMatchObject([{ path: ['obstacles', position, 'id'], code: 'invalid_type' }]);
        },
    );

    it('moves a pointer at an option along with the element it is an option of', () => {
        const [first, second] = example.obstacles;
        const waiting = edited(
            example,
            add(`obstacles.${first.id}.closedWhen`),
            { kind: 'switch', path: `obstacles.${first.id}.closedWhen`, to: 'successOnOption' },
            set(`obstacles.${first.id}.closedWhen.element`, second.id),
        );
        expect(waiting.obstacles[0].closedWhen).toEqual({
            kind: 'successOnOption',
            element: second.id,
            option: second.options[0].id,
        });
        const dog = example.complications[0].id;
        const triggered = edited(example, add(`complications.${dog}.triggers`, '', 'criticalFailure'));
        const last = triggered.complications[0].triggers.length - 1;
        const narrowed = edited(triggered, add(`complications.${dog}.triggers.${last}.option`));
        expect(narrowed.complications[0].triggers[last]).toHaveProperty('option');
        const moved = edited(narrowed, set(`complications.${dog}.triggers.${last}.obstacle`, second.id));
        expect(moved.complications[0].triggers[last]).toEqual({ kind: 'criticalFailure', obstacle: second.id });
    });

    it('sets a value, and addresses an item of a list with ids by its id', () => {
        const after = edited(example, set('obstacles.counting-floor.options.give-the-password.approach', 'Walk in'));
        const floor = after.obstacles.find(({ id }) => id === 'counting-floor');
        expect(floor?.options.find(({ id }) => id === 'give-the-password')?.approach).toBe('Walk in');
    });

    it('addresses an item of any other list by its position', () => {
        const after = edited(example, set('clock.changes.0.amount', 3));
        expect(after.clock.changes[0]).toEqual({ fromRound: 7, amount: 3 });
    });

    it('is refused when the design would not parse, with the error at the field', () => {
        expect(refusal(example, set('awareness.failAt', 0))).toEqual([
            expect.objectContaining({ path: ['awareness', 'failAt'], code: 'too_small', field: 'awareness.failAt' }),
        ]);
        const [error] = refusal(example, set('obstacles.counting-floor.name', ''));
        const position = example.obstacles.findIndex(({ id }) => id === 'counting-floor');
        expect(error).toMatchObject({ path: ['obstacles', position, 'name'], field: 'obstacles.counting-floor.name' });
    });

    it('renames when the field is an id, so that no pointer is left behind', () => {
        const result = edit(example, set('obstacles.counting-floor.id', 'floor'));
        expect(result).toMatchObject({ ok: true, path: 'obstacles.floor' });
        expect(result.ok && checkDesign(result.design)).toEqual([]);
    });
});

describe('remove', () => {
    it('takes an item out of a list and leaves pointers at it for the checker to report', () => {
        const after = edited(example, { kind: 'remove', path: 'obstacles.counting-floor' });
        expect(after.obstacles.map(({ id }) => id)).not.toContain('counting-floor');
        expect(checkDesign(after)).toContainEqual(
            expect.objectContaining({
                code: 'unknownReference',
                data: expect.objectContaining({ id: 'counting-floor' }),
            }),
        );
    });

    it('takes away an optional field, and puts a field with a default back to it', () => {
        const closing = edited(blank, add('obstacles', 'Gate'), add('obstacles.gate.closedWhen'));
        expect(closing.obstacles[0].closedWhen).toEqual({ kind: 'any', conditions: [] });
        expect(
            'closedWhen' in edited(closing, { kind: 'remove', path: 'obstacles.gate.closedWhen' }).obstacles[0],
        ).toBe(false);
        expect(edited(example, { kind: 'remove', path: 'clock' }).clock).toEqual(blank.clock);
    });

    it('is refused for a field the design cannot do without', () => {
        expect(refusal(example, { kind: 'remove', path: 'awareness.failAt' })).toEqual([
            expect.objectContaining({ path: ['awareness', 'failAt'], code: 'invalid_type', field: 'awareness.failAt' }),
        ]);
    });
});

describe('add', () => {
    it('adds an element with an id made from its name, unique in the whole design', () => {
        const first = edit(blank, add('obstacles', 'The Gate!'));
        expect(first).toMatchObject({ ok: true, path: 'obstacles.the-gate', changed: ['obstacles'] });
        const twice = edited(blank, add('obstacles', 'Gate'), add('complications', 'Gate'), add('timers', 'Gate'));
        expect([twice.obstacles[0].id, twice.complications[0].id, twice.timers[0].id]).toEqual([
            'gate',
            'gate-2',
            'gate-3',
        ]);
        expect(twice.timers[0]).toMatchObject({ name: 'Gate', rounds: 1 });
    });

    it('starts a new obstacle with two check options, so that the checker has nothing to say about it', () => {
        const { obstacles } = edited(blank, add('obstacles', 'Gate'));
        expect(obstacles[0]).toMatchObject({ id: 'gate', name: 'Gate', scope: 'group', ip: 1 });
        expect(obstacles[0].options.map(({ id }) => id)).toEqual(['option', 'option-2']);
        expect(checkDesign(edited(blank, add('obstacles', 'Gate')))).toEqual([]);
    });

    it('makes an id from the kind of an element that has no name, and starts thresholds in rising order', () => {
        const banded = edited(blank, add('awareness.bands', 'Calm'), add('awareness.bands', 'Roused'));
        expect(banded.awareness.bands.map(({ id, thresholds }) => [id, thresholds])).toEqual([
            ['calm', [{ id: 'threshold', from: 0, gmText: '' }]],
            ['roused', [{ id: 'threshold-2', from: 1, gmText: '' }]],
        ]);
        const earlier = edited(
            banded,
            set('awareness.bands.roused.thresholds.threshold-2.from', 9),
            add('awareness.bands.calm.thresholds'),
        );
        expect(earlier.awareness.bands[0].thresholds.map(({ from }) => from)).toEqual([0, 10]);
        expect(edited(blank, add('preparation.extraDays')).preparation.extraDays[0].id).toBe('extra-day');
    });

    it('adds a check option with an id that is free among the options beside it', () => {
        const gate = edited(blank, add('obstacles', 'Gate'), add('obstacles.gate.options'));
        expect(gate.obstacles[0].options.map(({ id }) => id)).toEqual(['option', 'option-2', 'option-3']);
    });

    it('adds an item of the kind asked for, pointing at the first element there is to point at', () => {
        const start = edited(blank, add('obstacles', 'Gate'), add('timers', 'Bell'));
        const noted = edited(
            start,
            add('timers.bell.effects', 'Careful now', 'bonusNote'),
            add('timers.bell.effects', '', 'ip'),
        );
        expect(noted.timers[0].effects).toEqual([
            { kind: 'bonusNote', text: 'Careful now' },
            { kind: 'ip', obstacle: 'gate', amount: 0 },
        ]);
        expect(
            edit(noted, add('timers.bell.effects')).ok &&
                edited(noted, add('timers.bell.effects')).timers[0].effects[2],
        ).toEqual({
            kind: 'ap',
            amount: 0,
            pool: 'visible',
        });
    });

    it('is refused when a pointer it needs has nothing to point at, or the kind is unknown', () => {
        const timed = edited(blank, add('timers', 'Bell'));
        expect(refusal(timed, add('timers.bell.effects', '', 'ip'))).toEqual([
            { path: [], code: 'nothingToPointAt', data: { expected: ['obstacle'] }, field: 'timers.bell.effects' },
        ]);
        expect(refusal(timed, add('timers.bell.effects', '', 'nonsense'))[0]).toMatchObject({ code: 'unknownKind' });
        expect(refusal(timed, add('timers.bell.effects', '', 'bonusNote'))[0]).toMatchObject({ code: 'too_small' });
    });

    it('starts a pointer at an option on an element that has options', () => {
        const base = edited(
            blank,
            add('complications', 'Dog'),
            add('obstacles', 'Gate'),
            add('obstacles.gate.closedWhen'),
        );
        const waiting = edited(base, { kind: 'switch', path: 'obstacles.gate.closedWhen', to: 'successOnOption' });
        expect(waiting.obstacles[0].closedWhen).toEqual({ kind: 'successOnOption', element: 'gate', option: 'option' });
    });

    it('creates an optional field or a result for a degree where there is none, and only there', () => {
        const gate = edited(
            blank,
            add('obstacles', 'Gate'),
            add('obstacles.gate.results.failure'),
            add('obstacles.gate.autoComplete'),
        );
        expect(gate.obstacles[0].results).toEqual({ failure: { gmText: '', playerText: '', effects: [] } });
        expect(gate.obstacles[0].autoComplete).toEqual({ when: { kind: 'any', conditions: [] }, effects: [] });
        expect(refusal(gate, add('obstacles.gate.autoComplete'))[0]).toMatchObject({ code: 'alreadyThere' });
    });

    it('puts a new item before the position asked for', () => {
        const two = edited(blank, add('flags', 'B'), { ...add('flags', 'A'), at: 0 });
        expect(two.flags.map(({ id }) => id)).toEqual(['a', 'b']);
    });
});

describe('a new value that would take effect at once', () => {
    // A design is live as soon as it is stored. What the least that parses would do at once, a new value must not.
    const start = edited(blank, add('obstacles', 'Gate'), add('obstacles', 'Wall'), add('objectives', 'In'));
    const reduced = (design: Design) => reduce(design, { level: 3, members: [{ id: 'pc1', name: '' }] }, {});

    it('starts a condition that closes or completes something as one that never holds', () => {
        const never = { kind: 'any', conditions: [] };
        const edits = [
            add('obstacles.gate.closedWhen'),
            add('obstacles.gate.autoComplete'),
            add('objectives.in.autoComplete'),
        ];
        const guarded = edited(start, ...edits, add('obstacles.gate.options.option.closedWhen'));
        expect(guarded.obstacles[0]).toMatchObject({ closedWhen: never, autoComplete: { when: never } });
        expect(guarded.obstacles[0].options[0].closedWhen).toEqual(never);
        expect(guarded.objectives[0].autoComplete).toEqual(never);
        const state = reduced(guarded);
        expect(state.obstacles.gate.status).toBe('open');
        expect(state.obstacles.gate.options.option.closed).toBe(false);
        expect(state.objectives.in.complete).toBe(false);
        // A condition that only allows something starts as one that holds, which changes nothing either.
        const allowed = edited(start, add('obstacles.gate.requirements.condition'));
        expect(reduced(allowed).obstacles.gate.status).toBe('open');
    });

    it('starts a DC override at the DC the option has, so that it changes nothing until it is edited', () => {
        const fixed = edited(
            start,
            { kind: 'switch', path: 'obstacles.gate.options.option.dc', to: 'fixed' },
            set('obstacles.gate.options.option.dc.value', 23),
        );
        const overridden = edited(fixed, add('obstacles.gate.options.option.dcOverrides'));
        expect(overridden.obstacles[0].options[0].dcOverrides).toEqual([
            { when: { kind: 'any', conditions: [] }, dc: { kind: 'fixed', value: 23 } },
        ]);
        expect(reduced(overridden).obstacles.gate.options.option.dc.value).toBe(23);
        // It never holds, so it neither hides a later change of the option's own DC nor an override it is put before.
        const changed = edited(overridden, set('obstacles.gate.options.option.dc.value', 27));
        expect(reduced(changed).obstacles.gate.options.option.dc.value).toBe(27);
        const real = edited(
            overridden,
            { kind: 'switch', path: 'obstacles.gate.options.option.dcOverrides.0.when', to: 'all' },
            set('obstacles.gate.options.option.dcOverrides.0.dc.value', 15),
            { ...add('obstacles.gate.options.option.dcOverrides'), at: 0 },
        );
        expect(reduced(real).obstacles.gate.options.option.dc.value).toBe(15);
    });

    it('starts an IP target at what the objective can reach for the smallest party, or at 1 with no obstacles', () => {
        const toTarget = { kind: 'switch' as const, path: 'objectives.in.completion', to: 'ipTarget' };
        expect(edited(start, toTarget).objectives[0].completion).toEqual({ kind: 'ipTarget', target: 1, required: [] });
        const listed = edited(
            start,
            set('obstacles.gate.ip', 4),
            set('obstacles.wall.scope', 'individual'),
            set('obstacles.wall.ip', 2),
            add('objectives.in.obstacles'),
            add('objectives.in.obstacles'),
            set('objectives.in.obstacles.1', 'wall'),
            toTarget,
        );
        expect(listed.objectives[0].completion).toMatchObject({ kind: 'ipTarget', target: 6 });
        expect(reduced(listed).objectives.in.complete).toBe(false);
        expect(checkDesign(listed)).toEqual([]);
    });

    it('starts a change of the clock after every other, at the amount the clock adds then', () => {
        const once = edited(blank, set('clock.amount', 2), add('clock.changes'));
        expect(once.clock.changes).toEqual([{ fromRound: 2, amount: 2 }]);
        const again = edited(
            once,
            set('clock.changes.0.fromRound', 5),
            set('clock.changes.0.amount', 3),
            add('clock.changes'),
        );
        expect(again.clock.changes[1]).toEqual({ fromRound: 6, amount: 3 });
    });

    it('starts a scaled number at 1, wherever one is new and in whichever form', () => {
        const dog = edited(blank, add('complications', 'Dog'), add('complications.dog.ip'));
        expect(dog.complications[0].ip).toBe(1);
        expect(start.obstacles[0].ip).toBe(1);
        const scaled = edited(blank, add('complications', 'Dog'), add('complications.dog.ip', '', 'group'));
        expect(scaled.complications[0].ip).toEqual({ base: 1, add: 0, beyond: 0 });
    });

    it('starts what waits for a threshold at the highest one, not the one the run opens on', () => {
        const banded = edited(
            blank,
            add('awareness.bands', 'Calm'),
            add('awareness.bands', 'Roused'),
            add('complications', 'Dog'),
            add('complications.dog.automaticResult'),
            add('timers', 'Bell'),
        );
        const waiting = edited(banded, add('complications.dog.triggers'), add('timers.bell.startsWhen'));
        expect(waiting.complications[0].triggers).toEqual([
            { kind: 'thresholdFirstReached', threshold: 'threshold-2' },
        ]);
        expect(waiting.timers[0].startsWhen).toEqual({ threshold: 'threshold-2' });
        const state = reduced(waiting);
        expect(state.complications.dog.active).toBe(false);
        expect(state.timers.bell.status).toBe('idle');
        expect(refusal(blank, add('timers.bell.startsWhen'))).toMatchObject([{ code: 'unknownPath' }]);
        const none = edited(blank, add('timers', 'Bell'));
        expect(refusal(none, add('timers.bell.startsWhen'))).toMatchObject([{ code: 'nothingToPointAt' }]);
    });
});

describe('switch', () => {
    const gate = edited(blank, add('obstacles', 'Gate'), add('timers', 'Bell'), add('timers.bell.effects'));

    it('turns a value into another kind with valid defaults', () => {
        const jumping = edited(gate, { kind: 'switch', path: 'timers.bell.effects.0', to: 'jumpToNextBand' });
        expect(jumping.timers[0].effects).toEqual([{ kind: 'jumpToNextBand' }]);
        const noted = edited(gate, {
            kind: 'switch',
            path: 'timers.bell.effects.0',
            to: 'encounterNote',
            text: 'Guards!',
        });
        expect(noted.timers[0].effects).toEqual([{ kind: 'encounterNote', text: 'Guards!' }]);
    });

    it('keeps the fields that every kind shares', () => {
        const library = edited(blank, add('edgeLibrary', 'Pass'), set('edgeLibrary.pass.gmTruth', 'Forged'));
        const leaky = edited(library, { kind: 'switch', path: 'edgeLibrary.pass', to: 'leaky' });
        expect(leaky.edgeLibrary[0]).toEqual({
            id: 'pass',
            name: 'Pass',
            playerText: '',
            gmTruth: 'Forged',
            kind: 'leaky',
            hiddenAp: { amount: 0, when: 'gained' },
        });
    });

    it('turns a value into another of the alternatives it has, named by the control', () => {
        const scaled = edited(gate, { kind: 'switch', path: 'obstacles.gate.ip', to: 'group' });
        // What the two forms share is kept: the plain number is the base of the scaled one, and back again.
        const more = edited(gate, set('obstacles.gate.ip', 6), {
            kind: 'switch',
            path: 'obstacles.gate.ip',
            to: 'group',
        });
        expect(scaled.obstacles[0].ip).toEqual({ base: 1, add: 0, beyond: 0 });
        expect(more.obstacles[0].ip).toEqual({ base: 6, add: 0, beyond: 0 });
        expect(edited(more, { kind: 'switch', path: 'obstacles.gate.ip', to: 'number' }).obstacles[0].ip).toBe(6);
        // Asked for the form it already has, it stays as it is.
        expect(edited(more, { kind: 'switch', path: 'obstacles.gate.ip', to: 'group' }).obstacles[0].ip).toEqual({
            base: 6,
            add: 0,
            beyond: 0,
        });
        const plain = edited(gate, set('obstacles.gate.ip', 6), {
            kind: 'switch',
            path: 'obstacles.gate.ip',
            to: 'number',
        });
        expect(plain.obstacles[0].ip).toBe(6);
    });

    it('is refused for a value that has no kinds', () => {
        expect(refusal(gate, { kind: 'switch', path: 'obstacles.gate.name', to: 'x' })[0]).toMatchObject({
            code: 'notSwitchable',
        });
    });
});

describe('duplicate', () => {
    it('copies an element to the place after it under a new id, and keeps the pointers inside the copy', () => {
        const result = edit(example, { kind: 'duplicate', path: 'obstacles.counting-floor' });
        if (!result.ok) expect.fail('refused');
        const position = example.obstacles.findIndex(({ id }) => id === 'counting-floor');
        const [original, copy] = result.design.obstacles.slice(position, position + 2);
        expect(result.path).toBe('obstacles.counting-floor-2');
        expect(copy).toEqual({ ...original, id: 'counting-floor-2' });
        expect(result.design.obstacles).toHaveLength(example.obstacles.length + 1);
    });

    it('gives every element inside the copy a new id too, and leaves the ids of its check options', () => {
        const banded = edited(blank, add('awareness.bands', 'Calm'), {
            kind: 'duplicate',
            path: 'awareness.bands.calm',
        });
        expect(
            banded.awareness.bands.map(({ id, thresholds }) => [id, thresholds.map((threshold) => threshold.id)]),
        ).toEqual([
            ['calm', ['threshold']],
            ['calm-2', ['threshold-2']],
        ]);
    });

    it('copies a check option under an id free among the options beside it', () => {
        const result = edit(example, { kind: 'duplicate', path: 'obstacles.counting-floor.options.give-the-password' });
        expect(result).toMatchObject({ ok: true, path: 'obstacles.counting-floor.options.give-the-password-2' });
    });

    it('copies an item of a list without ids, and is refused for what is not an item of a list', () => {
        const twice = edited(example, { kind: 'duplicate', path: 'clock.changes.0' });
        expect(twice.clock.changes).toEqual([example.clock.changes[0], example.clock.changes[0]]);
        expect(refusal(example, { kind: 'duplicate', path: 'clock' })[0]).toMatchObject({ code: 'notAnItem' });
    });
});

describe('a position that is no whole number', () => {
    it.each([Number.NaN, 1.5, Number.POSITIVE_INFINITY])('is refused: %s', (position) => {
        const first = example.obstacles[0].id;
        expect(refusal(example, { kind: 'move', path: `obstacles.${first}`, to: position })).toMatchObject([
            { code: 'notAPosition' },
        ]);
        expect(refusal(example, { ...add('flags', 'Flag'), at: position })).toMatchObject([{ code: 'notAPosition' }]);
    });
});

describe('move', () => {
    it('puts an item at another position of its list, and its path stays the same when it has an id', () => {
        const ids = example.obstacles.map(({ id }) => id);
        const result = edit(example, { kind: 'move', path: `obstacles.${ids[2]}`, to: 0 });
        expect(result).toMatchObject({ ok: true, path: `obstacles.${ids[2]}` });
        expect(result.ok && result.design.obstacles.map(({ id }) => id)).toEqual([
            ids[2],
            ids[0],
            ids[1],
            ...ids.slice(3),
        ]);
    });

    it('says the new position of an item that has no id', () => {
        const flagged = designOf({
            flags: [{ id: 'a', label: 'A' }],
            startOptions: [{ id: 'warned', label: 'Warned', setFlags: [{ flag: 'a' }, { flag: 'a', value: false }] }],
        });
        const result = edit(flagged, { kind: 'move', path: 'startOptions.warned.setFlags.0', to: 5 });
        expect(result).toMatchObject({ ok: true, path: 'startOptions.warned.setFlags.1' });
        expect(result.ok && result.design.startOptions[0].setFlags.map(({ value }) => value)).toEqual([false, true]);
    });
});

describe('rename', () => {
    it('is refused for an id another element has, and for an id another option of the same element has', () => {
        const taken = example.complications[0].id;
        expect(refusal(example, { kind: 'rename', path: 'obstacles.counting-floor', id: taken })).toEqual([
            { path: [], code: 'idTaken', data: { id: taken }, field: 'obstacles.counting-floor' },
        ]);
        const gate = designOf({
            obstacles: [{ id: 'gate', name: 'Gate', scope: 'group', ip: 1, options: twoOptions() }],
        });
        expect(refusal(gate, { kind: 'rename', path: 'obstacles.gate.options.first', id: 'second' })[0]).toMatchObject({
            code: 'idTaken',
        });
    });

    it('is refused for an id that is not one, by the parser', () => {
        const errors = refusal(example, { kind: 'rename', path: 'obstacles.counting-floor', id: 'no spaces' });
        expect(new Set(errors.map(({ code }) => code))).toEqual(new Set(['invalid_format']));
        expect(errors.map(({ field }) => field)).toContain('obstacles.no spaces.id');
    });

    it('does nothing when the id is the one it has', () => {
        expect(edited(example, { kind: 'rename', path: 'obstacles.counting-floor', id: 'counting-floor' })).toEqual(
            example,
        );
    });
});
