import { describe, expect, it } from 'vitest';
import { checkDesign } from '../../../src/rules/checker';
import { blankDesign, formAt, pointerChoices } from '../../../src/rules/editing';
import { parseDesign } from '../../../src/rules/schema/design';
import { design as designOf, twoOptions } from '../helpers';
import { edit, edited, exampleDesign, refusal } from './helpers';

const blank = blankDesign();
const example = exampleDesign();
const add = (path: string, text?: string, as?: string) => ({ kind: 'add' as const, path, text, as });
const set = (path: string, value: unknown) => ({ kind: 'set' as const, path, value });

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

describe('set', () => {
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
        expect(closing.obstacles[0].closedWhen).toEqual({ kind: 'all', conditions: [] });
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
        expect(gate.obstacles[0].autoComplete).toEqual({ when: { kind: 'all', conditions: [] }, effects: [] });
        expect(refusal(gate, add('obstacles.gate.autoComplete'))[0]).toMatchObject({ code: 'alreadyThere' });
    });

    it('puts a new item before the position asked for', () => {
        const two = edited(blank, add('flags', 'B'), { ...add('flags', 'A'), at: 0 });
        expect(two.flags.map(({ id }) => id)).toEqual(['a', 'b']);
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
        expect(scaled.obstacles[0].ip).toEqual({ base: 0, add: 0, beyond: 0 });
        expect(edited(scaled, { kind: 'switch', path: 'obstacles.gate.ip', to: 'number' }).obstacles[0].ip).toBe(0);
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
