import type { ElementKind, IdOwner, StartRule } from '../schema/field-meta';

/** The words for one value of a choice: the value, and the language key of its label. */
export interface Choice {
    value: string;
    label: string;
}

/**
 * What every field says about itself. The keys are language keys below the module's own root key. `hint` is a key
 * the language file may leave out; every other key must be there.
 */
interface FieldBase {
    label: string;
    hint: string;
    /** The field may be left out of a design altogether. */
    optional: boolean;
    /** What the field holds when the author leaves it out. Absent when it has no default. */
    default?: unknown;
    /** The value of the field tells an element that has no name from the others of its kind. */
    marks?: true;
    /** The rule by which a new value of the field starts, where the least that parses would take effect at once. */
    starts?: StartRule;
}

/** One line of text, text of several lines, text that Foundry enriches, and the path of an image. */
export type TextForm = 'line' | 'long' | 'rich' | 'image';

interface Controls {
    /** `required` asks for at least one character. */
    text: { control: 'text'; form: TextForm; required: boolean };
    number: { control: 'number'; integer: boolean; min?: number; max?: number };
    toggle: { control: 'toggle' };
    choice: { control: 'choice'; choices: Choice[] };
    /** A value the schema fixes, such as the schema version. Shown at most, never edited. */
    constant: { control: 'constant'; value: unknown };
    /** The id of the element or check option the field sits in. Changing it is a rename. */
    id: { control: 'id'; owner: IdOwner };
    /** The id of another element, of one of the kinds in `to`. Edited as a choice of the elements that exist. */
    pointer: { control: 'pointer'; to: ElementKind[] };
    /** The id of a check option of the element that the field `element`, beside this one, points at. */
    optionPointer: { control: 'optionPointer'; element: string };
    /**
     * `keyed` says that the items have an id of their own and are addressed by it in a path. Without it they are
     * addressed by their position.
     * `groups` says that the list holds pointers at elements that belong to the element the list is in.
     */
    list: { control: 'list'; item: Field; min: number; keyed?: IdOwner; groups?: true };
    group: { control: 'group'; fields: Fields };
    /**
     * One of several shapes, told apart by the value of the `discriminator` field. `shared` are the fields every
     * kind has, which keep their values when the kind changes. `defaultKind` is the kind of a value that names none.
     */
    kindSwitch: { control: 'kindSwitch'; discriminator: string; shared: Fields; kinds: Kind[]; defaultKind?: string };
    /** An entry for each of a fixed set of keys, each of which may be left out. */
    byKey: { control: 'byKey'; keys: Choice[]; value: Field };
    /** One of several forms that a value's own type tells apart: a number or a group, an id or a group. */
    oneOf: { control: 'oneOf'; alternatives: Alternative[] };
    /** A shape that is described once, under `definitions`, because many fields have it or it contains itself. */
    definition: { control: 'definition'; name: string };
}

export type Fields = Record<string, Field>;

export interface Kind {
    kind: string;
    label: string;
    fields: Fields;
}

export interface Alternative {
    label: string;
    field: Field;
}

export type Field = { [Name in keyof Controls]: FieldBase & Controls[Name] }[keyof Controls];

export type FieldOf<Control extends keyof Controls> = FieldBase & Controls[Control];

/** What a field says that depends on the control it is, without what every field says. */
export type FieldContent = Controls[keyof Controls];

/** Every field of a design, as a form needs to know it. `definitions` are the shapes that `definition` fields name. */
export interface FieldDescription {
    root: FieldOf<'group'>;
    definitions: Record<string, Field>;
}
