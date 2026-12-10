import type { Design } from '../rules/schema/design';
import type { StoredFieldKind } from './stored-fields';

/**
 * The update that writes the changed top-level fields of a design, each one whole. Foundry merges an update into a
 * field it stores as an object (`common/data/fields.mjs`, ObjectField#_updateDiff), which would keep a key the edit
 * took away, so those are written as a forced replacement. Any other field is replaced by an update anyway.
 */
export function designUpdate(
    design: Design,
    changed: string[],
    kinds: Record<string, StoredFieldKind>,
    replace: <Value>(value: Value) => Value,
): FoundryData {
    const values = design as unknown as Record<string, unknown>;
    return Object.fromEntries(
        changed.map((field) => {
            const value = values[field];
            return [`system.${field}`, kinds[field] === 'object' ? replace(value) : value];
        }),
    );
}
