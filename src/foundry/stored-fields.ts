/**
 * How the Foundry data model stores one top-level field of `system`. `object` fields take partial updates key by key,
 * which is what lets the run append one event to its log in one small update. Everything else is replaced whole.
 */
export type StoredFieldKind = 'object' | 'any';

interface JsonSchemaObject {
    properties?: Record<string, { type?: unknown }>;
}

/**
 * The top-level fields of `system`, read from the JSON Schema the rules publish, so that the Foundry data model never
 * restates the schema. Foundry drops any key its model does not list, so every property must be here.
 */
export function storedFieldKinds(jsonSchema: JsonSchemaObject): Record<string, StoredFieldKind> {
    return Object.fromEntries(
        Object.entries(jsonSchema.properties ?? {}).map(([key, property]) => [
            key,
            property.type === 'object' ? 'object' : 'any',
        ]),
    );
}
