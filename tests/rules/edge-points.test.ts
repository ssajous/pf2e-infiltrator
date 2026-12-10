import { describe, expect, it } from 'vitest';
import { checkDesign } from '../../src/rules/checker';
import { helpfulUnspent, saveToLibrary, unspent } from '../../src/rules/edge-points';
import { parseDesign } from '../../src/rules/schema/design';
import type { EdgePoint } from '../../src/rules/schema/edge-points';
import { design, twoOptions } from './helpers';

const pass: EdgePoint = { name: "A Dockworker's Pass", playerText: 'A stamped pass', gmTruth: 'Genuine', kind: 'good' };
const tip: EdgePoint = {
    name: 'Loose Lips',
    playerText: '',
    gmTruth: 'He talks',
    kind: 'leaky',
    hiddenAp: { amount: 1, when: 'spent' },
    restriction: { text: 'On the wharf', targets: ['gate'] },
};
const gate = { id: 'gate', name: 'Gate', scope: 'group' as const, ip: 1, options: twoOptions() };

describe('saveToLibrary', () => {
    it('adds the Edge Point to the library under an id made from its name, and says which', () => {
        const before = design({ obstacles: [gate] });
        const { design: after, id } = saveToLibrary(before, pass);
        expect(id).toBe('a-dockworkers-pass');
        expect(after.edgeLibrary).toEqual([{ id, ...pass }]);
        expect({ ...after, edgeLibrary: [] }).toEqual(before);
    });

    it('does not change the design it is given', () => {
        const before = design({ edgeLibrary: [{ id: 'old', name: 'Old' }] });
        const copy = structuredClone(before);
        saveToLibrary(before, pass);
        expect(before).toEqual(copy);
    });

    it('keeps everything about the Edge Point: its kind, its restriction and what it leaks', () => {
        const { design: after, id } = saveToLibrary(design({ obstacles: [gate] }), tip);
        expect(after.edgeLibrary).toEqual([{ id: 'loose-lips', ...tip }]);
        expect(id).toBe('loose-lips');
    });

    it('gives a design that still parses and that the checker has nothing to say about', () => {
        const { design: after } = saveToLibrary(design({ obstacles: [gate] }), tip);
        expect(parseDesign(after)).toEqual({ ok: true, design: after });
        expect(checkDesign(after)).toEqual([]);
    });

    it('takes the next free id when the name is taken, by any element of the design', () => {
        const taken = design({
            obstacles: [{ ...gate, id: 'loose-lips' }],
            edgeLibrary: [{ id: 'loose-lips-2', name: 'Other' }],
        });
        expect(saveToLibrary(taken, { ...tip, restriction: undefined } as EdgePoint).id).toBe('loose-lips-3');
        const twice = saveToLibrary(saveToLibrary(design(), pass).design, pass);
        expect(twice.id).toBe('a-dockworkers-pass-2');
        expect(twice.design.edgeLibrary).toHaveLength(2);
    });

    it('falls back to a plain id for a name with no letters or digits', () => {
        expect(saveToLibrary(design(), { ...pass, name: '???' }).id).toBe('edge-point');
    });
});

describe('unspent and helpful Edge Points', () => {
    const held = (kind: EdgePoint['kind'], spent: boolean) => ({
        id: `${kind}-${spent ? 'spent' : 'held'}`,
        spent,
        edgePoint: { kind },
    });
    const all = (['good', 'leaky', 'dud', 'cursed'] as const).flatMap((kind) => [held(kind, false), held(kind, true)]);

    it('keeps the unspent ones, of every kind', () => {
        expect(unspent(all).map(({ id }) => id)).toEqual(['good-held', 'leaky-held', 'dud-held', 'cursed-held']);
    });

    it('counts as helpful only an unspent good or leaky one, which turns a failure into a success', () => {
        expect(helpfulUnspent(all).map(({ id }) => id)).toEqual(['good-held', 'leaky-held']);
    });
});
