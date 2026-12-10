import { describeDesignFields } from '../fields';
import { owned } from '../fields/own-ids';
import { type Dc, dcSchema } from '../schema/checks';
import type { Design } from '../schema/design';
import { type FieldPath, locate, pathOf } from './paths';

export type { FieldPath };

/** The path of the value that keys and list positions lead to, such as the path of a parser's error. */
export const fieldPathOf = (design: Design, steps: PropertyKey[]): FieldPath =>
    pathOf(describeDesignFields(), design, steps);

/** The path of the element with an id, such as the element a checker warning is about. None when no element has it. */
export function elementPath(design: Design, id: string): FieldPath | undefined {
    const element = owned(design).find((candidate) => candidate.owner !== 'option' && candidate.id === id);
    return element && fieldPathOf(design, element.path);
}

/** The DC at a path, such as a DC a form shows, to be worked out for a party. None when no DC is there. */
export function dcAt(design: Design, path: FieldPath): Dc | undefined {
    const parsed = dcSchema.safeParse(locate(describeDesignFields(), design, path)?.value);
    return parsed.success ? parsed.data : undefined;
}
