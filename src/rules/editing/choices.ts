import { describeDesignFields } from '../fields';
import type { Field, FieldDescription } from '../fields/description';
import { type Owned, type Unnamed, owned } from '../fields/own-ids';
import type { Design } from '../schema/design';
import type { IdOwner } from '../schema/field-meta';
import { kindsPointedAt } from './blank';
import { type FieldPath, type Place, locate } from './paths';

/** Something a pointer may point at. */
export interface PointerChoice {
    id: string;
    name: string;
    owner: IdOwner;
    /** For a choice that has no name of its own, such as a threshold: what tells it from the others. */
    unnamed?: Unnamed;
}

/** The pointer a field is, behind a definition or as one of the alternatives it offers. */
export function pointerIn(description: FieldDescription, field: Field): Field | undefined {
    if (field.control === 'definition') return pointerIn(description, description.definitions[field.name]);
    if (field.control !== 'oneOf') return field;
    return field.alternatives.map((alternative) => pointerIn(description, alternative.field)).find(isPointer);
}

const isPointer = (field: Field | undefined): boolean =>
    field?.control === 'pointer' || field?.control === 'optionPointer';

const asChoice = ({ id, name, owner, unnamed }: PointerChoice): PointerChoice => ({
    id,
    name,
    owner,
    ...(unnamed && { unnamed }),
});

/** The fields beside a field and the object that holds them. */
type Beside = Place['beside'];

/**
 * What a pointer field may point at, among everything in a design that has an id: the elements of the kinds it
 * takes, or for a pointer at a check option the options of the element that the field beside it names, of a kind
 * that field can point at.
 */
export function choicesAmong(all: Owned[], pointer: Field | undefined, beside: Beside): PointerChoice[] {
    if (pointer?.control === 'pointer') {
        return all.filter(({ owner }) => owner !== 'option' && pointer.to.includes(owner)).map(asChoice);
    }
    if (pointer?.control !== 'optionPointer') return [];
    const element = beside?.value[pointer.element];
    const kinds = kindsPointedAt(beside?.fields[pointer.element]);
    const isOptionOfIt = ({ owner, element: of, elementKind }: Owned) =>
        owner === 'option' && of === element && elementKind !== undefined && kinds.includes(elementKind);
    return all.filter(isOptionOfIt).map(asChoice);
}

/**
 * What the pointer field at a path may point at, in the order the design has them. Empty when the path leads to no
 * pointer. A form offers these and never asks for an id to be typed.
 */
export function pointerChoices(design: Design, path: FieldPath): PointerChoice[] {
    const description = describeDesignFields();
    const place = locate(description, design, path);
    const pointer = place && pointerIn(description, place.field);
    return choicesAmong(owned(design), pointer, place?.beside);
}
