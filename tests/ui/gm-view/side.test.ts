import { describe, expect, it } from 'vitest';
import { designCheckModel } from '../../../src/ui/gm-view/models/design-check';
import { detailsOf } from '../../../src/ui/gm-view/models/details';
import { hasActedModel } from '../../../src/ui/gm-view/models/party';
import { adjustAp, start } from '../../rules/reducer/helpers';
import { example, inputOf, run } from './helpers';

describe('hasActedModel', () => {
    it('marks the PCs who have acted this round', () => {
        const chips = hasActedModel(inputOf(run(start('quiet-night')), { hasActed: ['pc2'] }));
        expect(chips.map(({ id, acted }) => [id, acted])).toEqual([
            ['pc1', false],
            ['pc2', true],
            ['pc3', false],
            ['pc4', false],
        ]);
    });

    it('marks the PCs a waiting complication holds up, naming it', () => {
        // Roll Call waits from the first Roused threshold and holds up every PC (it blocks its rollers, all of them).
        const chips = hasActedModel(inputOf(run(start('quiet-night'), adjustAp('visible', 10))));
        expect(chips.map(({ blocked, blockedBy }) => [blocked, blockedBy])).toEqual([
            [true, 'Roll Call'],
            [true, 'Roll Call'],
            [true, 'Roll Call'],
            [true, 'Roll Call'],
        ]);
        expect(hasActedModel(inputOf(run(start('quiet-night'))))[0]).toMatchObject({ blocked: false });
    });
});

describe('designCheckModel', () => {
    it('lists the checker warnings and the missing party', () => {
        expect(designCheckModel(inputOf(run(start('quiet-night'))))).toEqual({ noParty: false, warnings: [] });
        const broken = { ...example, obstacles: example.obstacles.slice(1) };
        const model = designCheckModel({ ...inputOf(run(start('quiet-night'))), design: broken, partyFound: false });
        expect(model.noParty).toBe(true);
        expect(model.warnings.map(({ code, elementId }) => [code, elementId])).toContainEqual([
            'unknownReference',
            'get-inside',
        ]);
    });
});

describe('detailsOf', () => {
    const name = (id: string) => `<${id}>`;

    it('names ids, keeps plain values, names an Edge Point written out, and leaves the rest out', () => {
        const record = {
            kind: 'x',
            id: 'e1',
            seq: 1,
            obstacle: 'gate',
            text: 'hello',
            amount: -2,
            value: true,
            edgePoint: { name: 'A key' },
            list: [1],
        };
        expect(detailsOf(record, name)).toEqual({
            obstacle: '<gate>',
            text: 'hello',
            amount: -2,
            value: true,
            edgePoint: 'A key',
        });
    });
});
