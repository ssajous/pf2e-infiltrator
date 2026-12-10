import { describe, expect, it } from 'vitest';
import { references } from '../../../src/rules/fields/references';
import { design, optionInput, twoOptions } from '../helpers';

const obstacle = (id: string, extra: object = {}) => ({
    id,
    name: id,
    scope: 'group' as const,
    ip: 1,
    options: twoOptions(),
    ...extra,
});

describe('references', () => {
    it('finds an id that points at another element, with what it may point at, where it is and what it sits in', () => {
        const found = references(design({ objectives: [{ id: 'in', name: 'In', obstacles: ['gate', 'wall'] }] }));
        expect(found).toEqual([
            { expected: ['obstacle'], id: 'gate', path: ['objectives', 0, 'obstacles', 0], from: 'in' },
            { expected: ['obstacle'], id: 'wall', path: ['objectives', 0, 'obstacles', 1], from: 'in' },
        ]);
    });

    it('names the element, not the check option, that a pointer inside an option sits in', () => {
        const closed = optionInput('pick', { closedWhen: { kind: 'flag', flag: 'barred' } });
        const [found] = references(
            design({ obstacles: [obstacle('gate', { options: [closed, optionInput('force')] })] }),
        );
        expect(found).toEqual({
            expected: ['flag'],
            id: 'barred',
            path: ['obstacles', 0, 'options', 0, 'closedWhen', 'flag'],
            from: 'gate',
        });
    });

    it('gives a pointer the option that the field beside it narrows it to, as one reference', () => {
        const waits = { kind: 'successOnOption' as const, element: 'gate', option: 'first' };
        const found = references(design({ obstacles: [obstacle('door', { closedWhen: waits })] }));
        expect(found).toEqual([
            {
                expected: ['obstacle', 'complication', 'opportunity', 'activity'],
                id: 'gate',
                path: ['obstacles', 0, 'closedWhen', 'element'],
                from: 'door',
                option: 'first',
                optionPath: ['obstacles', 0, 'closedWhen', 'option'],
            },
        ]);
    });

    it('leaves the option out when the field beside the pointer is left out', () => {
        const trigger = { kind: 'criticalFailure' as const, obstacle: 'gate' };
        const [found] = references(
            design({ complications: [{ id: 'dog', name: 'Dog', automaticResult: {}, triggers: [trigger] }] }),
        );
        expect(found).toEqual({
            expected: ['obstacle'],
            id: 'gate',
            path: ['complications', 0, 'triggers', 0, 'obstacle'],
            from: 'dog',
        });
    });

    it('finds a library id in a grant, and nothing in an Edge Point written out in place but its targets', () => {
        const grants = [
            { kind: 'grantEdgePoint' as const, edgePoint: 'pass' },
            {
                kind: 'grantEdgePoint' as const,
                edgePoint: { name: 'Rope', restriction: { text: 'Walls', targets: ['wall'] } },
            },
        ];
        const found = references(design({ timers: [{ id: 'bell', name: 'Bell', rounds: 1, effects: grants }] }));
        expect(found.map(({ expected, id, path }) => [expected, id, path.join('.')])).toEqual([
            [['edgePoint'], 'pass', 'timers.0.effects.0.edgePoint'],
            [['obstacle', 'complication'], 'wall', 'timers.0.effects.1.edgePoint.restriction.targets.0'],
        ]);
    });

    it('finds pointers at any depth of a condition', () => {
        const nested = {
            kind: 'all' as const,
            conditions: [{ kind: 'not' as const, condition: { kind: 'bandReached' as const, band: 'roused' } }],
        };
        const found = references(design({ obstacles: [obstacle('gate', { requirements: { condition: nested } })] }));
        expect(found.map(({ id, path }) => [id, path.join('.')])).toEqual([
            ['roused', 'obstacles.0.requirements.condition.conditions.0.condition.band'],
        ]);
    });
});
