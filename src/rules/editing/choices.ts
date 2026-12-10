import { describeDesignFields } from '../fields';
import type { Field, FieldDescription } from '../fields/description';
import { owned } from '../fields/own-ids';
import type { Design } from '../schema/design';
import type { IdOwner } from '../schema/field-meta';
import { type FieldPath, locate } from './paths';

/** Something a pointer may point at. */
export interface PointerChoice {
    id: string;
    name: string;
    owner: IdOwner;
}

/** The pointer a field is, behind a definition or as one of the alternatives it offers. */
function pointerIn(description: FieldDescription, field: Field): Field | undefined {
    if (field.control === 'definition') return pointerIn(description, description.definitions[field.name]);
    if (field.control !== 'oneOf') return field;
    return field.alternatives.map((alternative) => pointerIn(description, alternative.field)).find(isPointer);
}

const isPointer = (field: Field | undefined): boolean =>
    field?.control === 'pointer' || field?.control === 'optionPointer';

/**
 * What the pointer field at a path may point at, in the order the design has them: the elements of the kinds it
 * takes, or for a pointer at a check option the options of the element that the field beside it names. Empty when
 * the path leads to no pointer. A form offers these and never asks for an id to be typed.
 */
export function pointerChoices(design: Design, path: FieldPath): PointerChoice[] {
    const description = describeDesignFields();
    const place = locate(description, design, path);
    const pointer = place && pointerIn(description, place.field);
    const all = owned(design);
    const choice = ({ id, name, owner }: PointerChoice): PointerChoice => ({ id, name, owner });
    if (pointer?.control === 'pointer') {
        return all.filter(({ owner }) => owner !== 'option' && pointer.to.includes(owner)).map(choice);
    }
    if (pointer?.control !== 'optionPointer') return [];
    const element = place?.beside?.value[pointer.element];
    return all.filter((option) => option.owner === 'option' && option.element === element).map(choice);
}
