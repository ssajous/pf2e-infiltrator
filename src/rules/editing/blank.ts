import { thresholdTrack } from '../awareness';
import { LONE_PC } from '../checker';
import { FEWEST_OPTIONS } from '../checker/options';
import { clockAmountAt } from '../clock';
import { ipOffered } from '../obstacle-ip';
import { elementIds, optionsIn } from '../elements';
import type { Field, FieldDescription, FieldOf, Fields } from '../fields/description';
import { freeId, idFromName } from '../ids';
import { type Design, parseDesign } from '../schema/design';
import type { ElementKind, IdOwner, StartRule } from '../schema/field-meta';
import { DESIGN_SCHEMA_VERSION } from '../migrations';

type Plain = Record<string, unknown>;

/**
 * The codes with which the editing rules refuse an edit of their own accord, before the parser sees it. A refusal
 * with a code not listed here does not compile, so an interface that words each of these words every refusal.
 */
export const REFUSAL_CODES = [
    'unknownPath',
    'notAnItem',
    'alreadyThere',
    'nothingToPointAt',
    'unknownKind',
    'notSwitchable',
    'idTaken',
    'nothingToRename',
    'notASingleValue',
    'notAPosition',
    'stale',
    'unguarded',
    'unknownEdit',
] as const;

export type RefusalCode = (typeof REFUSAL_CODES)[number];

/** Why a value could not be made or an edit could not be carried out, when it is not the parser that says so. */
export class Refused extends Error {
    constructor(
        readonly code: RefusalCode,
        readonly data: Record<string, unknown> = {},
    ) {
        super(code);
    }
}

/** What making a new value draws on. */
export interface Making {
    description: FieldDescription;
    design: Design;
    /** The words for every text the new value cannot do without: an element's name or label, a note's text. */
    text: string;
    /** The element ids in use, to which every id made is added. */
    taken: Set<string>;
    /** The ids of the check options beside a new option, to which every option id made is added. */
    takenOptions: Set<string>;
    /** The object that holds the field or the list that the new value goes into. */
    holder?: Plain;
}

// The least Awareness Points a design can fail at. A blank design has to name some number, and the author sets it.
const LEAST_FAIL_AT = 1;

/** The smallest design that parses, for an author to start from. */
export function blankDesign(): Design {
    const parsed = parseDesign({ schemaVersion: DESIGN_SCHEMA_VERSION, awareness: { failAt: LEAST_FAIL_AT } });
    if (!parsed.ok) throw new Error('the blank design does not parse');
    return parsed.design;
}

// What an id is made from when its owner has no name to make it from: `extraDay` gives `extra-day`.
const idWord = (owner: IdOwner): string => owner.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** A new id: from the words when what it names is named by them, and from the kind of thing it is otherwise. */
function newId(making: Making, owner: IdOwner, named: boolean): string {
    const taken = owner === 'option' ? making.takenOptions : making.taken;
    const id = freeId(taken, idFromName(named ? making.text : '', idWord(owner)));
    taken.add(id);
    return id;
}

const isName = (field: Field): boolean => field.control === 'text' && field.required;

/** The first element the design has of any of the kinds, for a new pointer to start at. */
function firstOf(design: Design, kinds: readonly ElementKind[], wanted: (id: string) => boolean = () => true): string {
    const ids = elementIds(design);
    const id = kinds.flatMap((kind) => ids[kind]).find(wanted);
    if (id === undefined) throw new Refused('nothingToPointAt', { expected: kinds });
    return id;
}

const optionsOf = (design: Design, kinds: readonly ElementKind[], element: unknown) =>
    typeof element === 'string' ? optionsIn(design)(kinds, element) : [];

/** The kinds of element that a pointer field takes. None for a field that is no pointer. */
export const kindsPointedAt = (field: Field | undefined): readonly ElementKind[] =>
    field?.control === 'pointer' ? field.to : [];

/** The first check option of an element, for a new pointer at one of its options to start at. */
export function firstOption(design: Design, kinds: readonly ElementKind[], element: unknown): string {
    const [first] = optionsOf(design, kinds, element);
    if (!first) throw new Refused('nothingToPointAt', { expected: ['option'] });
    return first.id;
}

const mustBeGiven = (field: Field): boolean => !field.optional && !('default' in field);

function blankFields(making: Making, fields: Fields): Plain {
    const needed = Object.entries(fields).filter(([, field]) => mustBeGiven(field));
    const options = needed.filter(([, field]) => field.control === 'optionPointer') as [
        string,
        FieldOf<'optionPointer'>,
    ][];

    const named = needed.some(([, field]) => isName(field));
    const blank: Plain = {};
    for (const [name, field] of needed) {
        if (field.control === 'optionPointer') continue;
        if (field.control === 'id') {
            blank[name] = newId(making, field.owner, named);
            continue;
        }
        // A pointer that an option is chosen under must start at an element that has options to choose.
        const narrowed = field.control === 'pointer' && options.some(([, option]) => option.element === name);
        const hasOptions = (id: string) => narrowed && optionsOf(making.design, field.to, id).length > 0;
        blank[name] = narrowed ? firstOf(making.design, field.to, hasOptions) : blankFor(making, field);
    }
    for (const [name, { element }] of options) {
        blank[name] = firstOption(making.design, kindsPointedAt(fields[element]), blank[element]);
    }
    return blank;
}

// An obstacle that needs no IP is overcome as soon as it exists, which a running run would show at once.
const FIRST_IP = 1;

// Any of no conditions never holds.
const NEVER = { kind: 'any', conditions: [] };

/** A scaled number in its scaled form with the base given, and anything else as it is. */
export const withBase = (value: unknown, base: number): unknown =>
    typeof value === 'object' && value !== null && 'base' in value ? { ...value, base } : value;

/** The IP that the obstacles an objective lists offer the smallest party: what the checker holds a target to. */
function reachableBy(design: Design, objective: Plain | undefined): number {
    const listed = Array.isArray(objective?.obstacles) ? objective.obstacles : [];
    const offered = design.obstacles
        .filter(({ id }) => listed.includes(id))
        .reduce((total, obstacle) => total + ipOffered(obstacle, LONE_PC), 0);
    return offered || FIRST_IP;
}

/** A change of the clock that changes nothing: after every other, at what the clock adds by then. */
function nextClockChange({ clock }: Design): Plain {
    const fromRound = Math.max(1, ...clock.changes.map((change) => change.fromRound)) + 1;
    return { fromRound, amount: clockAmountAt({ ...clock, enabled: true }, fromRound) };
}

/**
 * Each rule the schema can name for how a new value starts (`StartRule`). `least` is the least that parses, for a
 * rule that only changes part of it, and `as` the kind or alternative that was asked for.
 */
const STARTS: Record<StartRule, (making: Making, least: () => unknown, as?: string) => unknown> = {
    neverHolds: () => structuredClone(NEVER),
    neverCompletes: (_making, least) => ({ ...(least() as Plain), when: structuredClone(NEVER) }),
    // Asked for in its scaled form, it is the same 1 for every party.
    one: (_making, least, as) => (as === undefined ? FIRST_IP : withBase(least(), FIRST_IP)),
    // It never holds, so it hides neither a later change of the option's DC nor an override it is put before.
    optionsOwnDc: ({ holder }, least) => ({
        ...(least() as Plain),
        when: structuredClone(NEVER),
        ...(holder?.dc !== undefined && { dc: structuredClone(holder.dc) }),
    }),
    highestThreshold: ({ design }, least) => {
        const track = thresholdTrack(design.awareness);
        const highest = track.reduce<(typeof track)[number] | undefined>(
            (best, step) => (best === undefined || step.from > best.from ? step : best),
            undefined,
        );
        return highest?.id ?? least();
    },
    nextClockChange: ({ design }) => nextClockChange(design),
    reachableTarget: ({ design, holder }, least) => {
        const blank = least() as Plain;
        return 'target' in blank ? { ...blank, target: reachableBy(design, holder) } : blank;
    },
};

const itemOf = (field: Field): Field => (field.control === 'list' ? field.item : field);

/** What a new element starts with beyond what its schema asks for. */
const STARTS_WITH: Partial<Record<IdOwner, (making: Making, fields: Fields) => Plain>> = {
    // A band starts at its first threshold, so a band without one starts nowhere.
    band: (making, { thresholds }) => ({ thresholds: [blankFor(making, itemOf(thresholds))] }),
    // Thresholds rise, so a new one starts above every one there is, and the first of a design at 0.
    threshold: ({ design }) => ({
        from: Math.max(-1, ...thresholdTrack(design.awareness).map(({ from }) => from)) + 1,
    }),
    // Fewer options than the checker asks of an obstacle would put a warning on every new one.
    obstacle: (making, { options }) => {
        const inside = { ...making, takenOptions: new Set<string>() };
        const option = itemOf(options);
        return { options: Array.from({ length: FEWEST_OPTIONS }, () => blankFor(inside, option)) };
    },
};

function blankGroup(making: Making, fields: Fields): Plain {
    const blank = blankFields(making, fields);
    const id = Object.values(fields).find((field) => field.control === 'id');
    const extra = id?.control === 'id' ? STARTS_WITH[id.owner]?.(making, fields) : undefined;
    return { ...blank, ...extra };
}

function blankKind(making: Making, field: FieldOf<'kindSwitch'>, as: string | undefined): Plain {
    const wanted = as ?? field.defaultKind ?? field.kinds[0].kind;
    const kind = field.kinds.find((candidate) => candidate.kind === wanted);
    if (!kind) throw new Refused('unknownKind', { kind: wanted });
    return { [field.discriminator]: kind.kind, ...blankGroup(making, { ...field.shared, ...kind.fields }) };
}

// The alternative asked for by its control, or else the first one that can be made: a pointer cannot when the design
// has nothing for it to point at.
function blankAlternative(making: Making, { alternatives }: FieldOf<'oneOf'>, as: string | undefined): unknown {
    const named = alternatives.find(({ field }) => field.control === as);
    if (named) return blankFor(making, named.field);
    let refusal: unknown;
    for (const { field } of alternatives) {
        try {
            return blankFor(making, field, as);
        } catch (error) {
            refusal ??= error;
        }
    }
    throw refusal;
}

/**
 * A new value for a field: the least that parses, with every default left for the parser to fill in. `as` asks for a
 * kind of a kind-switched value, or for an alternative by the control it is.
 */
export function blankFor(making: Making, field: Field, as?: string): unknown {
    const least = () => leastFor(making, field, as);
    return field.starts ? STARTS[field.starts](making, least, as) : least();
}

function leastFor(making: Making, field: Field, as?: string): unknown {
    switch (field.control) {
        case 'definition':
            return leastFor(making, making.description.definitions[field.name], as);
        case 'oneOf':
            return blankAlternative(making, field, as);
        case 'kindSwitch':
            return blankKind(making, field, as);
        case 'group':
            return blankGroup(making, field.fields);
        case 'list':
            return Array.from({ length: field.min }, () => blankFor(making, field.item));
        case 'byKey':
            return {};
        case 'text':
            return field.required ? making.text : '';
        case 'number':
            return field.min ?? 0;
        case 'toggle':
            return false;
        case 'choice':
            return field.choices[0].value;
        case 'constant':
            return field.value;
        case 'id':
            return newId(making, field.owner, false);
        case 'pointer':
            return firstOf(making.design, field.to);
        // Which options there are depends on the element the field beside this one names, which `blankFields` knows.
        case 'optionPointer':
            throw new Refused('nothingToPointAt', { expected: ['option'] });
    }
}
