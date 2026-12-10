import { describe, expect, it } from 'vitest';
import { checkDesign } from '../../src/rules/checker';
import { definedIn, elementIds, isDefined } from '../../src/rules/elements';
import { applyOptionEffectEvent } from '../../src/rules/events';
import { reduce } from '../../src/rules/reducer';
import { design as designOf, optionInput } from './helpers';
import { partyOf } from './reducer/helpers';

// Element ids are meant to be unique across a design, and the checker warns when they are not. A design that
// breaks that still has to be read rightly, since it is what an import can bring.
const shared = designOf({
    obstacles: [{ id: 'x', name: 'X', scope: 'group', ip: 1, options: [optionInput('a'), optionInput('b')] }],
    complications: [{ id: 'x', name: 'X', options: [optionInput('c')] }],
});

describe('what a design defines', () => {
    it('lists the ids of its elements by kind, in the order it has them', () => {
        expect(elementIds(shared)).toMatchObject({ obstacle: ['x'], complication: ['x'], flag: [] });
    });

    it('finds an option on the element of the kind asked for, when another kind has the same id', () => {
        const has = definedIn(shared);
        expect(has({ expected: ['obstacle'], id: 'x', option: 'a' })).toBe(true);
        expect(has({ expected: ['complication'], id: 'x', option: 'c' })).toBe(true);
        expect(has({ expected: ['obstacle'], id: 'x', option: 'c' })).toBe(false);
        expect(has({ expected: ['obstacle', 'complication'], id: 'x', option: 'c' })).toBe(true);
        expect(isDefined(shared, { expected: ['timer'], id: 'x' })).toBe(false);
    });

    it('lets the checker find that option too, and miss one that neither element has', () => {
        const waits = (option: string) => ({ kind: 'successOnOption' as const, element: 'x', option });
        const pointing = (option: string) =>
            designOf({
                objectives: [{ id: 'in', name: 'In', obstacles: ['x'], autoComplete: waits(option) }],
                obstacles: [
                    { id: 'x', name: 'X', scope: 'group', ip: 1, options: [optionInput('a'), optionInput('b')] },
                ],
                complications: [{ id: 'x', name: 'X', options: [optionInput('c')] }],
            });
        const unknown = (option: string) =>
            checkDesign(pointing(option)).filter(({ code }) => code.startsWith('unknown'));
        expect(unknown('a')).toEqual([]);
        expect(unknown('c')).toEqual([]);
        expect(unknown('z')).toEqual([{ code: 'unknownOption', elementId: 'in', data: { element: 'x', option: 'z' } }]);
    });

    it('does not orphan an event that names an option of the obstacle', () => {
        const event = applyOptionEffectEvent({ id: 'e1', seq: 1, time: 1, user: 'gm' }, 'x', 'a');
        expect(reduce(shared, partyOf(), { e1: event }).orphans).toEqual([]);
    });
});
