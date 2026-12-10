import type { IdOwner } from '../schema/field-meta';
import type { Alternative, Field, FieldDescription, FieldOf, Fields } from './description';

type Plain = Record<string, unknown>;

/** A field that says what a value is by itself: never a `definition` or a `oneOf`, which only lead to one. */
export type Shape = Exclude<Field, FieldOf<'definition'> | FieldOf<'oneOf'>>;

const isPlainObject = (value: unknown): value is Plain =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whether a value has the type that a control holds. A `oneOf` tells its alternatives apart by this alone. */
function holds(shape: Shape, value: unknown): boolean {
    switch (shape.control) {
        case 'number':
            return typeof value === 'number';
        case 'toggle':
            return typeof value === 'boolean';
        case 'list':
            return Array.isArray(value);
        case 'group':
        case 'kindSwitch':
        case 'byKey':
            return isPlainObject(value);
        case 'constant':
            return value === shape.value;
        default:
            return typeof value === 'string';
    }
}

/** The alternative of a `oneOf` that a value is written in. None when the value fits none of them. */
export function alternativeFor(
    description: FieldDescription,
    { alternatives }: FieldOf<'oneOf'>,
    value: unknown,
): Alternative | undefined {
    return alternatives.find(({ field }) => {
        const shape = shapeOf(description, field, value);
        return shape !== undefined && holds(shape, value);
    });
}

/**
 * What a value is, behind any `definition` and `oneOf` its field is declared as. None when the field offers
 * alternatives and the value fits none of them.
 */
export function shapeOf(description: FieldDescription, field: Field, value: unknown): Shape | undefined {
    if (field.control === 'definition') return shapeOf(description, description.definitions[field.name], value);
    if (field.control !== 'oneOf') return field;
    const alternative = alternativeFor(description, field, value);
    return alternative && shapeOf(description, alternative.field, value);
}

/** The kind a value of a `kindSwitch` is: the one it names, or the default when it names none. */
export const kindOf = ({ discriminator, defaultKind }: FieldOf<'kindSwitch'>, value: Plain): string | undefined => {
    const named = value[discriminator];
    return typeof named === 'string' ? named : defaultKind;
};

/** The fields of a group, or of a kind-switched value as the kind it is, the shared ones first. */
export function fieldsOf(shape: FieldOf<'group'> | FieldOf<'kindSwitch'>, value: Plain): Fields {
    if (shape.control === 'group') return shape.fields;
    const kind = kindOf(shape, value);
    return { ...shape.shared, ...shape.kinds.find((candidate) => candidate.kind === kind)?.fields };
}

/** What a value with fields is the id of, when one of its fields is its own id, and which field that is. */
export function ownIdOf(fields: Fields, value: Plain): { owner: IdOwner; id: string; idField: string } | undefined {
    for (const [idField, field] of Object.entries(fields)) {
        const id = value[idField];
        if (field.control === 'id' && typeof id === 'string') return { owner: field.owner, id, idField };
    }
    return undefined;
}

/** One value of a design, met while walking all of it. */
export interface Visit {
    shape: Shape;
    value: unknown;
    /** Where the value is in the design: keys and list positions. */
    path: PropertyKey[];
    /** What the value sits in, outermost first: every element and check option around it. */
    within: { owner: IdOwner; id: string }[];
    /** For a field of a group or of a kind: its name, the fields beside it and the object that holds them. */
    name?: string;
    beside?: { fields: Fields; value: Plain };
}

type Visitor = (visit: Visit) => void;

/**
 * Visits every value a design holds, each with the field that describes it, parents before what they contain. A
 * field that is left out is not visited, and neither is a value that its field does not describe.
 */
export function visitFields(description: FieldDescription, design: unknown, visitor: Visitor): void {
    visitValue(description, description.root, design, visitor);
}

/** Visits a value that `field` describes and everything in it, as `visitFields` does for a whole design. */
export function visitValue(description: FieldDescription, field: Field, value: unknown, visitor: Visitor): void {
    const walk = (field: Field, value: unknown, at: Omit<Visit, 'shape' | 'value'>): void => {
        const shape = shapeOf(description, field, value);
        if (!shape || !holds(shape, value)) return;
        visitor({ ...at, shape, value });
        const { path, within } = at;
        if (shape.control === 'list') {
            (value as unknown[]).forEach((item, index) => walk(shape.item, item, { path: [...path, index], within }));
        } else if (shape.control === 'byKey') {
            for (const [key, entry] of Object.entries(value as Plain)) {
                walk(shape.value, entry, { path: [...path, key], within });
            }
        } else if (shape.control === 'group' || shape.control === 'kindSwitch') {
            const holder = value as Plain;
            const fields = fieldsOf(shape, holder);
            const own = ownIdOf(fields, holder);
            const inside = own ? [...within, own] : within;
            for (const [name, inner] of Object.entries(fields)) {
                if (holder[name] === undefined) continue;
                const beside = { fields, value: holder };
                walk(inner, holder[name], { path: [...path, name], within: inside, name, beside });
            }
        }
    };
    walk(field, value, { path: [], within: [] });
}
