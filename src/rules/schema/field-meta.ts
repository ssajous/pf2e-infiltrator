import { z } from 'zod';

/** The kinds of design element that carry an id of their own. Their ids share one namespace across the design. */
export const ELEMENT_KINDS = [
    'flag',
    'startOption',
    'band',
    'threshold',
    'reason',
    'objective',
    'obstacle',
    'complication',
    'opportunity',
    'timer',
    'edgePoint',
    'extraDay',
    'activity',
] as const;

export type ElementKind = (typeof ELEMENT_KINDS)[number];

/** The kinds of element that offer check options. */
export const CHECKED_KINDS = ['obstacle', 'complication', 'opportunity', 'activity'] as const satisfies ElementKind[];

/** What has an id of its own: an element, or a check option, whose id only has to be unique in its element. */
export type IdOwner = ElementKind | 'option';

/**
 * The rules by which a new value starts as something that changes nothing until the author edits it. A design is
 * live as soon as it is stored, so a new value must not close an obstacle, drop a DC or complete an objective by
 * being there. The schema names the rule at the field, and the editing rules carry each one out.
 *
 * - `neverHolds`: a condition that closes or completes something while it holds starts as one that never does.
 * - `neverCompletes`: the same for an automatic completion, which is a condition with effects.
 * - `one`: a scaled number starts at 1, since something that needs 0 Infiltration Points is done already.
 * - `optionsOwnDc`: a DC override starts at the DC the option has, under a condition that never holds.
 * - `highestThreshold`: what waits for a threshold starts at the highest one, which a run does not open on.
 * - `nextClockChange`: a change of the clock starts after every other, at the amount the clock adds by then.
 * - `reachableTarget`: an IP target starts at what the objective's obstacles offer the smallest party.
 */
export type StartRule =
    | 'neverHolds'
    | 'neverCompletes'
    | 'one'
    | 'optionsOwnDc'
    | 'highestThreshold'
    | 'nextClockChange'
    | 'reachableTarget';

/**
 * What the schema of a field cannot say by its type, written once where the field is defined. Whatever reads a design
 * field by field takes it from here: the editor's description of the fields, the checker's search for ids that point
 * at nothing, and a rename that has to find every pointer.
 */
export interface FieldMeta<Value = string> {
    /** How a string is edited when it is more than one line of plain text. */
    text?: 'long' | 'rich' | 'image';
    /** The field is the id of what it sits in. */
    ownId?: IdOwner;
    /** The field holds the id of an element of one of these kinds. */
    pointsAt?: readonly ElementKind[];
    /** The field holds the id of an option of the element that the named field beside it points at. */
    optionOf?: string;
    /** The values of a choice already have their words in the language file, under this key of the module. */
    choiceLabels?: string;
    /**
     * Some values of a choice already have their words elsewhere in the language file, under these keys. Set it
     * through `withChoiceWords` or the words of a `kindUnion`, which let only a value the field can hold be a key.
     */
    choiceWords?: Readonly<Partial<Record<Value & string, string>>>;
    /** Fields that an author fills in the same way share their labels under this name. */
    labels?: string;
    /** On a list of pointers: the elements it points at belong to the element the list is in. */
    groups?: true;
    /** The value of this field tells an element that has no name from the others of its kind. */
    marks?: true;
    /** How a new value of the field starts, when the least that parses would take effect at once. */
    starts?: StartRule;
}

/**
 * A registry of its own and not Zod's global one (`.meta()`): the global one copies every key into the published
 * JSON Schema, where these would be keywords no validator knows.
 */
export const fieldMeta = z.registry<FieldMeta>();

/**
 * A choice with words from elsewhere for some of its values. The registry cannot hold a field's own values in its
 * type, so this is how the words are tied to them: a key that is no value of the choice does not compile.
 */
export function withChoiceWords<Choice extends z.ZodEnum>(
    choice: Choice,
    choiceWords: FieldMeta<z.output<Choice>>['choiceWords'],
): Choice {
    fieldMeta.add(choice, { choiceWords });
    return choice;
}
