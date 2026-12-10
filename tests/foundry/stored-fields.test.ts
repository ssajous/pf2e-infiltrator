import { describe, expect, it } from 'vitest';
import { storedFieldKinds } from '../../src/foundry/stored-fields';
import { cardJsonSchema } from '../../src/rules/schema/card';
import { designJsonSchema } from '../../src/rules/schema/design';
import { runJsonSchema } from '../../src/rules/schema/run';

describe('storedFieldKinds', () => {
    it('stores the run log as an object, so that one event is appended without resending the log', () => {
        expect(storedFieldKinds(runJsonSchema())).toEqual({
            schemaVersion: 'any',
            designId: 'any',
            partyId: 'any',
            hasActed: 'any',
            log: 'object',
        });
    });

    it('lists every top-level field of the design', () => {
        const kinds = storedFieldKinds(designJsonSchema());
        expect(Object.keys(kinds)).toEqual(Object.keys(designJsonSchema().properties as object));
        expect(kinds.awareness).toBe('object');
        expect(kinds.obstacles).toBe('any');
    });

    it('stores every field of a card whole', () => {
        expect(storedFieldKinds(cardJsonSchema())).toEqual({ schemaVersion: 'any', kind: 'any', id: 'any' });
    });

    it('has no fields for a schema without properties', () => {
        expect(storedFieldKinds({})).toEqual({});
    });
});
