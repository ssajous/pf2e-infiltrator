import { describe, expect, it } from 'vitest';
import { designJsonSchema } from '../../src/rules/schema/design';
import { blankDesign } from '../../src/rules/editing';
import { designUpdate } from '../../src/foundry/design-update';
import { storedFieldKinds } from '../../src/foundry/stored-fields';

const replaced = <Value>(value: Value): Value => ({ replaced: value }) as Value;

describe('designUpdate', () => {
    it('writes each changed field whole, forcing out what an object field would otherwise keep', () => {
        const design = blankDesign();
        const update = designUpdate(
            design,
            ['awareness', 'obstacles', 'round'],
            storedFieldKinds(designJsonSchema()),
            replaced,
        );
        expect(update).toEqual({
            'system.awareness': { replaced: design.awareness },
            'system.obstacles': design.obstacles,
            'system.round': design.round,
        });
    });

    it('writes nothing that did not change', () => {
        expect(designUpdate(blankDesign(), [], {}, replaced)).toEqual({});
    });
});
