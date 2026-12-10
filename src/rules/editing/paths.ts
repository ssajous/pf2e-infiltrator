import type { Field, FieldDescription, FieldOf, Fields } from '../fields/description';
import { type Shape, fieldsOf, ownIdOf, shapeOf } from '../fields/walk';

type Plain = Record<string, unknown>;
type Holder = Record<PropertyKey, unknown>;

/**
 * Where a value of a design is, as the editor writes it: field names joined by dots, from the design down. An item
 * of a list whose items have an id of their own is named by that id (`obstacles.gate.options.pick.dc`), so the path
 * still means the same item when the list is reordered or another item is deleted. An item of any other list is
 * named by its position (`timers.bell.effects.0`). The empty path is the design itself.
 */
export type FieldPath = string;

const SEPARATOR = '.';

/** A place in a design that a path leads to. */
export interface Place {
    /** The field as the description declares it. */
    field: Field;
    /** What the value there is now. None when the place is empty: an optional field that is left out. */
    shape?: Shape;
    value: unknown;
    /** The keys and positions that lead to it in the design. */
    steps: PropertyKey[];
    /** The object or list that holds it. None for the design itself. */
    holder?: Holder;
    /** The list it is an item of. */
    list?: FieldOf<'list'>;
    /** For a field of a group or of a kind: its name, the fields beside it and the object that holds them. */
    name?: string;
    beside?: { fields: Fields; value: Plain };
    /** The id of the element the place is in, when it is in one. */
    element?: string;
}

function idOfItem(description: FieldDescription, list: FieldOf<'list'>, item: unknown): string | undefined {
    const shape = shapeOf(description, list.item, item);
    if (shape?.control !== 'group' && shape?.control !== 'kindSwitch') return undefined;
    return ownIdOf(fieldsOf(shape, item as Plain), item as Plain)?.id;
}

const POSITION = /^\d+$/;

function positionIn(description: FieldDescription, list: FieldOf<'list'>, items: unknown[], segment: string) {
    if (list.keyed) return items.findIndex((item) => idOfItem(description, list, item) === segment);
    return POSITION.test(segment) && Number(segment) < items.length ? Number(segment) : -1;
}

function into(description: FieldDescription, from: Place, segment: string): Place | undefined {
    const { shape, value } = from;
    if (!shape || value === undefined) return undefined;
    const holder = value as Holder;
    const enter = (field: Field, key: PropertyKey, more: Partial<Place> = {}): Place => ({
        field,
        value: holder[key],
        shape: holder[key] === undefined ? undefined : shapeOf(description, field, holder[key]),
        steps: [...from.steps, key],
        holder,
        ...(from.element !== undefined && { element: from.element }),
        ...more,
    });
    if (shape.control === 'list') {
        const position = positionIn(description, shape, value as unknown[], segment);
        return position < 0 ? undefined : enter(shape.item, position, { list: shape });
    }
    if (shape.control === 'byKey') {
        return shape.keys.some((key) => key.value === segment) ? enter(shape.value, segment) : undefined;
    }
    if (shape.control !== 'group' && shape.control !== 'kindSwitch') return undefined;
    const fields = fieldsOf(shape, value as Plain);
    // A path is text from outside. Only a field's own name is one: `constructor` is in every object.
    if (!Object.hasOwn(fields, segment)) return undefined;
    const own = ownIdOf(fields, value as Plain);
    const element = own && own.owner !== 'option' ? own.id : from.element;
    return enter(fields[segment], segment, {
        name: segment,
        beside: { fields, value: value as Plain },
        ...(element !== undefined && { element }),
    });
}

/** The place a path leads to. None when the design has no such place, which a path kept too long can come to. */
export function locate(description: FieldDescription, design: unknown, path: FieldPath): Place | undefined {
    const root: Place = { field: description.root, shape: description.root, value: design, steps: [] };
    if (path === '') return root;
    return path
        .split(SEPARATOR)
        .reduce<Place | undefined>((place, segment) => place && into(description, place, segment), root);
}

/** The path of the place that keys and positions lead to: what `locate` reads, for what a parser reports. */
export function pathOf(description: FieldDescription, design: unknown, steps: PropertyKey[]): FieldPath {
    const segments: string[] = [];
    let place: Place | undefined = { field: description.root, shape: description.root, value: design, steps: [] };
    for (const step of steps) {
        const list: Shape | undefined = place?.shape;
        const keyed = list?.control === 'list' && list.keyed !== undefined && typeof step === 'number';
        const id: string | undefined = keyed
            ? idOfItem(description, list, (place?.value as unknown[])[step])
            : undefined;
        const segment: string = id ?? String(step);
        segments.push(segment);
        place = place && into(description, place, segment);
    }
    return segments.join(SEPARATOR);
}

export const joinPath = (...segments: (string | number)[]): FieldPath =>
    segments.filter((segment) => segment !== '').join(SEPARATOR);
