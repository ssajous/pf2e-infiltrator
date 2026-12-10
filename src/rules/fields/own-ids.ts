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
    /** For one that has no name of its own, what tells it from the others. An interface words it. */
    unnamed?: Unnamed;
    /** The object that has the id, and where it is in the value that was searched. */
    value: Plain;
    path: PropertyKey[];
    /** The element a check option belongs to, and what kind of element that is. */
    element?: string;
    elementKind?: ElementKind;
}

/**
 * What tells an element that has no name of its own from the others of its kind: the name of the element it sits
 * in, and the value of the field that marks it (a threshold: its band, and the Awareness Points where it starts).
 * Either may be missing. It is data: which words go round it is for the interface to say.
 */
export interface Unnamed {
    within?: string;
    mark?: unknown;
}

// What a person calls a thing with an id: an element's name or label, a check option's approach, or else its id.
const NAMED_BY = ['name', 'label', 'approach'];

const ownName = (value: Plain): string | undefined =>
    NAMED_BY.map((field) => value[field]).find((name): name is string => typeof name === 'string' && name !== '');

export const nameOf = (value: Plain, id: string): string => ownName(value) ?? id;

const startsWith = (path: PropertyKey[], start: PropertyKey[]): boolean =>
    start.length < path.length && start.every((step, position) => path[position] === step);

/** Everything with an id of its own in a value that `field` describes, outermost first. */
export function ownedIn(description: FieldDescription, field: Field, value: unknown): Owned[] {
    const found: Owned[] = [];
    visitValue(description, field, value, ({ shape, value: held, path, within }) => {
        if (shape.control !== 'group' && shape.control !== 'kindSwitch') return;
        const holder = held as Plain;
        const fields = fieldsOf(shape, holder);
        const own = ownIdOf(fields, holder);
        if (!own) return;
        const inside = within.filter(({ owner }) => owner !== 'option').at(-1);
        const ofOption = own.owner === 'option' && inside !== undefined;
        const element = ofOption && { element: inside.id, elementKind: inside.owner as ElementKind };
        // The element it sits in was found before it, and is the last one whose path this path starts with.
        const around = found.filter((other) => other.owner !== 'option' && startsWith(path, other.path)).at(-1);
        const mark = Object.entries(fields).find(([, field]) => field.marks)?.[0];
        const unnamed = ownName(holder) === undefined && {
            unnamed: { ...(around && { within: around.name }), ...(mark !== undefined && { mark: holder[mark] }) },
        };
        found.push({ ...own, name: nameOf(holder, own.id), ...unnamed, value: holder, path, ...element });
    });
    return found;
}

/** Every element and check option of a design. */
export function owned(design: Design): Owned[] {
    const description = describeDesignFields();
    return ownedIn(description, description.root, design);
}
