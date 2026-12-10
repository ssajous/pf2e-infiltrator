import type { Design } from '../schema/design';
import type { ElementKind, IdOwner } from '../schema/field-meta';
import type { Field, FieldDescription } from './description';
import { describeDesignFields } from './index';
import { fieldsOf, ownIdOf, visitValue } from './walk';

type Plain = Record<string, unknown>;

/** Something in a design that has an id of its own: an element, or a check option of one. */
export interface Owned {
    owner: IdOwner;
    id: string;
    /** The field of `value` that holds the id. */
    idField: string;
    /** What a person calls it: its name or label, a check option's approach, or its id when it has neither. */
    name: string;
    /** The object that has the id, and where it is in the value that was searched. */
    value: Plain;
    path: PropertyKey[];
    /** The element a check option belongs to, and what kind of element that is. */
    element?: string;
    elementKind?: ElementKind;
}

// What a person calls a thing with an id: an element's name or label, a check option's approach, or else its id.
const NAMED_BY = ['name', 'label', 'approach'];

export const nameOf = (value: Plain, id: string): string =>
    NAMED_BY.map((field) => value[field]).find((name): name is string => typeof name === 'string' && name !== '') ?? id;

/** Everything with an id of its own in a value that `field` describes, outermost first. */
export function ownedIn(description: FieldDescription, field: Field, value: unknown): Owned[] {
    const found: Owned[] = [];
    visitValue(description, field, value, ({ shape, value: held, path, within }) => {
        if (shape.control !== 'group' && shape.control !== 'kindSwitch') return;
        const holder = held as Plain;
        const own = ownIdOf(fieldsOf(shape, holder), holder);
        if (!own) return;
        const inside = within.filter(({ owner }) => owner !== 'option').at(-1);
        const ofOption = own.owner === 'option' && inside !== undefined;
        const element = ofOption && { element: inside.id, elementKind: inside.owner as ElementKind };
        found.push({ ...own, name: nameOf(holder, own.id), value: holder, path, ...element });
    });
    return found;
}

/** Every element and check option of a design. */
export function owned(design: Design): Owned[] {
    const description = describeDesignFields();
    return ownedIn(description, description.root, design);
}
