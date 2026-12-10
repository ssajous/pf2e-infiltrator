import { describeDesignFields } from '../fields';
import { owned } from '../fields/own-ids';
import type { Design } from '../schema/design';
import { type FieldPath, pathOf } from './paths';

export type { FieldPath };

/** The path of the value that keys and list positions lead to, such as the path of a parser's error. */
export const fieldPathOf = (design: Design, steps: PropertyKey[]): FieldPath =>
    pathOf(describeDesignFields(), design, steps);

/** The path of the element with an id, such as the element a checker warning is about. None when no element has it. */
export function elementPath(design: Design, id: string): FieldPath | undefined {
    const element = owned(design).find((candidate) => candidate.owner !== 'option' && candidate.id === id);
    return element && fieldPathOf(design, element.path);
}
