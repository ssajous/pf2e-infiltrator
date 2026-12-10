import type { Field, FieldDescription, FieldOf, Fields } from '../fields/description';
import { type Shape, fieldsOf, ownIdOf, shapeOf } from '../fields/walk';
import type { ElementKind } from '../schema/field-meta';

type Plain = Record<string, unknown>;
type Holder = Record<PropertyKey, unknown>;

/**
 * Where a value of a design is, as the editor writes it: field names joined by dots, from the design down. An item
 * of a list whose items have an id of their own is named by that id (`obstacles.gate.options.pick.dc`), so the path
 * still means the same item when the list is reordered or another item is deleted. An item of any other list is
 * named by its position (`timers.bell.effects.0`). So is an item whose id another item of its list has too, with a
 * mark that no id can start with (`obstacles.#1`), so that a path never means two items. The empty path is the
 * design itself.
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
    /** The id and the kind of the element the place is in, when it is in one. */
    element?: string;
    elementKind?: ElementKind;
    /**
     * The outermost item on the way here that the path names by its position. A position names whatever is there
     * now, so an edit can ask whether that is still what the form showed (`seenAt`).
     */
    anchor?: unknown;
}

function idOfItem(description: FieldDescription, list: FieldOf<'list'>, item: unknown): string | undefined {
    const shape = shapeOf(description, list.item, item);
    if (shape?.control !== 'group' && shape?.control !== 'kindSwitch') return undefined;
    return ownIdOf(fieldsOf(shape, item as Plain), item as Plain)?.id;
}

const POSITION = /^\d+$/;
/** What marks a position in a list whose items are otherwise named by id. No id can start with it. */
const POSITION_MARK = '#';

/**
 * The segment that names each item of a list: its id when it has one that no other item of the list has, and its
 * position otherwise.
 */
export function segmentsOf(description: FieldDescription, list: FieldOf<'list'>, items: unknown[]): string[] {
    if (!list.keyed) return items.map((_item, position) => String(position));
    const ids = items.map((item) => idOfItem(description, list, item));
    const count = new Map<string | undefined, number>();
    for (const id of ids) count.set(id, (count.get(id) ?? 0) + 1);
    return ids.map((id, position) => (id !== undefined && count.get(id) === 1 ? id : `${POSITION_MARK}${position}`));
}

/** Whether a segment names an item by where it is and not by what it is. */
export const isPosition = (list: FieldOf<'list'>, segment: string): boolean =>
    !list.keyed || segment.startsWith(POSITION_MARK);

// Only the segment that `segmentsOf` gives an item names it, so that no item has two paths: an item with an id of
// its own is not also reached by its position.
function positionIn(description: FieldDescription, list: FieldOf<'list'>, items: unknown[], segment: string): number {
    if (list.keyed) return segmentsOf(description, list, items).indexOf(segment);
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
        ...(from.element !== undefined && { element: from.element, elementKind: from.elementKind }),
        ...(from.anchor !== undefined && { anchor: from.anchor }),
        ...more,
    });
    if (shape.control === 'list') {
        const position = positionIn(description, shape, value as unknown[], segment);
        if (position < 0) return undefined;
        const anchored = from.anchor === undefined && isPosition(shape, segment);
        return enter(shape.item, position, { list: shape, ...(anchored && { anchor: holder[position] }) });
    }
    if (shape.control === 'byKey') {
        return shape.keys.some((key) => key.value === segment) ? enter(shape.value, segment) : undefined;
    }
    if (shape.control !== 'group' && shape.control !== 'kindSwitch') return undefined;
    const fields = fieldsOf(shape, value as Plain);
    // A path is text from outside. Only a field's own name is one: `constructor` is in every object.
    if (!Object.hasOwn(fields, segment)) return undefined;
    const own = ownIdOf(fields, value as Plain);
    const inside = own && own.owner !== 'option' ? { element: own.id, elementKind: own.owner } : undefined;
    return enter(fields[segment], segment, {
        name: segment,
        beside: { fields, value: value as Plain },
        ...inside,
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
        const inList = list?.control === 'list' && typeof step === 'number';
        const segment: string = inList ? segmentsOf(description, list, place?.value as unknown[])[step] : String(step);
        segments.push(segment);
        place = place && into(description, place, segment);
    }
    return segments.join(SEPARATOR);
}

/** The path of what holds the value at a path: the list of an item, the group of a field. */
export const parentPath = (path: FieldPath): FieldPath => path.split(SEPARATOR).slice(0, -1).join(SEPARATOR);

export const joinPath = (...segments: (string | number)[]): FieldPath =>
    segments.filter((segment) => segment !== '').join(SEPARATOR);

// The 32-bit FNV-1a hash: its offset basis and its prime (http://www.isthe.com/chongo/tech/comp/fnv/).
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const DIGITS_AND_LETTERS = 36;

/** A short mark of a value, the same for the same value. Not a secret and not proof against intent. */
function fingerprint(value: unknown): string {
    const text = JSON.stringify(value) ?? '';
    let hash = FNV_OFFSET;
    for (let index = 0; index < text.length; index += 1) {
        hash = Math.imul(hash ^ text.charCodeAt(index), FNV_PRIME);
    }
    return (hash >>> 0).toString(DIGITS_AND_LETTERS);
}

/**
 * What a form saw at a place, for an edit to hand back. It is the mark of the value there, or of the whole item
 * that the path reaches by position when it reaches one: an edit made from a form that is no longer true to the
 * design would otherwise land on whatever now sits at that position.
 */
export const seenAt = ({ anchor, value }: Pick<Place, 'anchor' | 'value'>): string =>
    fingerprint(anchor !== undefined ? anchor : value);
