import { designSchema } from '../schema/design';
import { describeFields } from './describe';
import type { FieldDescription } from './description';

export type * from './description';

let described: FieldDescription | undefined;

/**
 * Every field of a design as a form needs to know it, worked out from the schema that also gives the types, the
 * validation and the JSON Schema. Nothing here is written field by field, so a field added to the schema is
 * described without any further work. The description is plain data and is the same every time.
 */
export function describeDesignFields(): FieldDescription {
    described ??= frozen(describeFields(designSchema));
    return described;
}

/** Everyone is handed the one description, so nobody may change it. */
function frozen<Value>(value: Value): Value {
    if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
        Object.freeze(value);
        Object.values(value).forEach(frozen);
    }
    return value;
}
