import { definedIn, takenIds } from '../elements';
import { describeDesignFields } from '../fields';
import type { Field, FieldDescription, FieldOf } from '../fields/description';
import { ownedIn } from '../fields/own-ids';
import { references } from '../fields/references';
import { alternativeFor, fieldsOf, kindOf } from '../fields/walk';
import { freeId } from '../ids';
import { byKind } from '../kinds';
import { type Design, parseDesign } from '../schema/design';
import { DEFINITIONS } from '../schema/definitions';
import type { SchemaError } from '../schema/errors';
import { type Making, Refused, blankFor, firstOption, kindsPointedAt, withBase } from './blank';
import { type FieldPath, type Place, locate, parentPath, pathOf, seenAt } from './paths';

type Plain = Record<string, unknown>;

/**
 * What an edit says of the form it was made from. It has to say one or the other, so that an interface cannot
 * leave the guard out by forgetting it.
 *
 * - `seen` is what the form showed (`FormNode.seen`): of the node at the path, and for a `move` of the list the
 *   item is in, since where the item lands depends on the whole list. The edit is refused as `stale` when the
 *   design no longer has that there: another GM changed it, or an item moved under a path that counts positions.
 * - `whateverIsThere` is for a caller that looked at no form, a script or a test. The edit is made on whatever
 *   the path leads to now.
 */
export type EditGuard = { seen: string } | { whateverIsThere: true };

/**
 * One change to a design. Every path is a `FieldPath`.
 *
 * - `set` gives the field at the path a value. On an id it is a rename.
 * - `remove` takes away the item of a list, the entry of a keyed field or an optional field at the path. A field
 *   with a default goes back to it. Pointers at a removed element are left for the checker to report.
 * - `add` makes a new value with valid defaults: a new item at the end of the list at the path (or before position
 *   `at`), or the optional field or keyed entry at the path when it is empty. `text` gives the words for whatever
 *   text the new value cannot do without, and a new element's id is made from it. `as` asks for a kind.
 * - `switch` turns a kind-switched value into another kind, keeping the fields every kind shares, or a value with
 *   alternatives into another of them, named by the control it is.
 * - `duplicate` copies the item at the path to the place after it. The copy and every element in it get new ids.
 *   Pointers inside the copy are kept as they are.
 * - `move` puts the item at the path at position `to` of its list.
 * - `rename` gives the element or check option at the path a new id, and updates every pointer at it.
 */
export type Edit = { path: FieldPath } & EditGuard &
    (
        | { kind: 'set'; value: unknown }
        | { kind: 'remove' }
        | { kind: 'add'; text?: string; as?: string; at?: number }
        | { kind: 'switch'; to: string; text?: string }
        | { kind: 'duplicate' }
        | { kind: 'move'; to: number }
        | { kind: 'rename'; id: string }
    );

/** What is wrong with an edit: a parser's error, or one of the editor's own, with the path of the field it is at. */
export interface EditError extends SchemaError {
    field: FieldPath;
}

export type EditResult =
    | {
          ok: true;
          design: Design;
          /** Where the value that the edit set, added, copied, moved or renamed is now. */
          path: FieldPath;
          /** The top-level fields of the design that the edit changed. */
          changed: string[];
      }
    | { ok: false; errors: EditError[] };

/** An edit at work: the description, and a copy of the design that the edit changes. */
interface Draft {
    description: FieldDescription;
    design: Design;
}

/** The place an edit names, or a refusal when the design has none there. */
function placeAt({ description, design }: Draft, path: FieldPath): Place {
    const place = locate(description, design, path);
    if (!place) throw new Refused('unknownPath', { path });
    return place;
}

function itemAt(draft: Draft, path: FieldPath): Place & { list: FieldOf<'list'>; holder: unknown[] } {
    const place = placeAt(draft, path);
    if (!place.list || place.value === undefined) throw new Refused('notAnItem', { path });
    return place as Place & { list: FieldOf<'list'>; holder: unknown[] };
}

const lastStep = ({ steps }: Place): PropertyKey => steps[steps.length - 1];

function put(place: Place, value: unknown): void {
    if (!place.holder) throw new Refused('unknownPath', { path: '' });
    place.holder[lastStep(place)] = value;
}

const making = ({ description, design }: Draft, place: Place, text = ''): Making => ({
    description,
    design,
    text,
    taken: takenIds(design),
    takenOptions: new Set(
        ownedIn(description, place.field, place.value).flatMap(({ owner, id }) => (owner === 'option' ? [id] : [])),
    ),
    ...(place.beside && { holder: place.beside.value }),
});

/** The field an id is the id of: the place itself when it is an item, or the item that holds an id field. */
function idOf(place: Place): { holder: Plain; name: string; field: FieldOf<'id'> } {
    if (place.shape?.control === 'id' && place.beside && place.name !== undefined) {
        return { holder: place.beside.value, name: place.name, field: place.shape };
    }
    const shape = place.shape;
    const fields =
        shape?.control === 'group' || shape?.control === 'kindSwitch' ? fieldsOf(shape, place.value as Plain) : {};
    const found = Object.entries(fields).find(([, field]) => field.control === 'id');
    if (!found) throw new Refused('nothingToRename', {});
    const [name, field] = found as [string, FieldOf<'id'>];
    return { holder: place.value as Plain, name, field };
}

/**
 * Gives an element or a check option another id, and takes along the pointers that can only mean it. A pointer that
 * may mean something else which still has the old id stays with that id: which of the two it meant cannot be told,
 * and the id still names something. That is another element of a kind the pointer can point at, or for an option
 * another option of such an element.
 */
function rename(draft: Draft, place: Place, id: string): PropertyKey[] {
    const { holder, name, field } = idOf(place);
    const before = holder[name];
    const steps = place.shape?.control === 'id' ? place.steps.slice(0, -1) : place.steps;
    if (before === id) return steps;
    const isOption = field.owner === 'option';
    const taken = isOption ? siblingsOf(draft, steps) : [...takenIds(draft.design)];
    if (taken.includes(id)) throw new Refused('idTaken', { id });
    holder[name] = id;
    const stillDefined = definedIn(draft.design);
    const design = draft.design as unknown as Plain;
    // An option is named together with the element it belongs to, which is the one its place is in.
    const { element, elementKind } = place;
    for (const { expected, id: pointed, option, path, optionPath } of references(draft.design)) {
        if (isOption) {
            const meant = option === before && pointed === element && expected.includes(elementKind as never);
            if (meant && optionPath && !stillDefined({ expected, id: pointed, option })) setAt(design, optionPath, id);
        } else if (pointed === before && expected.includes(field.owner as never)) {
            // A pointer narrowed to an option means the element that has that option, so it is asked with it.
            if (!stillDefined({ expected, id: pointed, option })) setAt(design, path, id);
        }
    }
    return steps;
}

/** The ids of the items of the list that the item at `steps` is in. */
function siblingsOf({ description, design }: Draft, steps: PropertyKey[]): string[] {
    const list = locate(description, design, pathOf(description, design, steps.slice(0, -1)));
    return ownedIn(description, list?.field ?? description.root, list?.value)
        .filter(({ path }) => path.length === 1)
        .map(({ id }) => id);
}

function setAt(root: Plain, steps: PropertyKey[], value: unknown): void {
    const holder = steps.slice(0, -1).reduce<Record<PropertyKey, unknown>>((at, step) => at[step] as Plain, root);
    holder[steps[steps.length - 1]] = value;
}

/** Gives the copy of an item, and every element inside it, an id nobody has. Option ids stay: they are its own. */
function withNewIds(draft: Draft, item: Place, copy: unknown): void {
    const taken = takenIds(draft.design);
    const siblings = new Set(siblingsOf(draft, item.steps));
    for (const { owner, id, idField, value, path } of ownedIn(draft.description, item.field, copy)) {
        const isItem = path.length === 0;
        if (owner === 'option' && !isItem) continue;
        const among = owner === 'option' ? siblings : taken;
        const fresh = freeId(among, id);
        value[idField] = fresh;
        among.add(fresh);
    }
}

/** The declared field of a value behind any definition, to see whether it switches kinds or alternatives. */
function switchable(description: FieldDescription, field: Field): Field {
    return field.control === 'definition' ? switchable(description, description.definitions[field.name]) : field;
}

/**
 * What a value keeps when it is written in another of its forms. Only a scaled number has forms that share
 * anything: the plain number is the base of the scaled one.
 */
function carriedOver({ field, value }: Place, fresh: unknown): unknown {
    if (field.control !== 'definition' || field.name !== DEFINITIONS.scaledNumber) return fresh;
    if (typeof value === 'number') return withBase(fresh, value);
    const before = value as Plain;
    return typeof fresh === 'number' && typeof before?.base === 'number' ? before.base : fresh;
}

function switched(draft: Draft, place: Place, to: string, text: string | undefined): unknown {
    const make = making(draft, place, text);
    const declared = switchable(draft.description, place.field);
    const alternative = declared.control === 'oneOf' && declared.alternatives.find(({ field }) => field.control === to);
    const now = declared.control === 'oneOf' && alternativeFor(draft.description, declared, place.value);
    // Asked for the form it already has, a value stays as it is.
    if (alternative && now && now.field.control === to) return place.value;
    if (alternative) return carriedOver(place, blankFor(make, alternative.field));
    const shape = place.shape;
    if (shape?.control !== 'kindSwitch') throw new Refused('notSwitchable', { to });
    const current = place.value as Plain;
    if (kindOf(shape, current) === to) return current;
    const kept = Object.fromEntries(
        Object.keys(shape.shared).flatMap((name) => (name in current ? [[name, current[name]]] : [])),
    );
    return { ...(blankFor(make, shape, to) as Plain), ...kept };
}

/** A new value for an empty place. A pointer at an option starts at the first option of the element beside it. */
function newValueAt(draft: Draft, place: Place, make: Making, as: string | undefined): unknown {
    const { field, beside } = place;
    if (field.control !== 'optionPointer') return blankFor(make, field, as);
    const kinds = kindsPointedAt(beside?.fields[field.element]);
    return firstOption(draft.design, kinds, beside?.value[field.element]);
}

const LEAVES: Field['control'][] = ['text', 'number', 'toggle', 'choice', 'id', 'pointer', 'optionPointer'];

/**
 * The single value at a place, which is all that `set` sets. Setting a whole element, list or group would let an id
 * change without its pointers following and let two elements take one id, so those are built with the other edits.
 */
function leafAt({ description }: Draft, place: Place): Field {
    const leaf = place.shape ?? switchable(description, place.field);
    if (!LEAVES.includes(leaf.control)) throw new Refused('notASingleValue', { control: leaf.control });
    return leaf;
}

/**
 * Keeps a pointer at an option true to the element it is an option of. When the pointer beside it moves to another
 * element, an option that may be left out is taken away, and one that must be there starts at that element's first.
 */
function followWithOptions(draft: Draft, { name, beside, shape }: Place, element: unknown): void {
    for (const [other, field] of Object.entries(beside?.fields ?? {})) {
        if (field.control !== 'optionPointer' || field.element !== name || beside?.value[other] === undefined) continue;
        if (field.optional) delete beside.value[other];
        else beside.value[other] = firstOption(draft.design, kindsPointedAt(shape), element);
    }
}

/** A position in a list, brought within it. A position that is no whole number is refused. */
function within(position: number, last: number): number {
    if (!Number.isInteger(position)) throw new Refused('notAPosition', { position: String(position) });
    return Math.min(Math.max(position, 0), last);
}

/** Refuses an edit made from a form that no longer shows what the design holds at its path. */
function mustBeAsSeen(draft: Draft, edit: Edit): void {
    // The type asks for one or the other. A macro is plain JavaScript and can leave both out, which is refused
    // too: an edit that says nothing of what it was made from must not pass for one that chose to.
    const guard: { seen?: unknown; whateverIsThere?: unknown } = edit;
    if (typeof guard.seen !== 'string' && guard.whateverIsThere !== true) throw new Refused('unguarded', {});
    if (!('seen' in edit)) return;
    const shown = edit.kind === 'move' ? parentPath(edit.path) : edit.path;
    if (seenAt(placeAt(draft, shown)) !== edit.seen) throw new Refused('stale', { path: edit.path });
}

type Handlers = Parameters<typeof byKind<Edit, [draft: Draft], PropertyKey[]>>[0];

/** Each kind of edit changes the draft and says where its subject is afterwards, as keys and positions. */
const EDITS: Handlers = {
    set: ({ path, value }, draft) => {
        const place = placeAt(draft, path);
        const leaf = leafAt(draft, place);
        // An id that is not text is left for the parser to refuse at the id, and is no rename of anything.
        if (leaf.control === 'id' && typeof value === 'string') return rename(draft, place, value);
        const moved = place.value !== value;
        put(place, value);
        if (leaf.control === 'pointer' && moved) followWithOptions(draft, place, value);
        return place.steps;
    },
    remove: ({ path }, draft) => {
        const place = placeAt(draft, path);
        if (!place.holder) throw new Refused('unknownPath', { path });
        if (Array.isArray(place.holder)) place.holder.splice(Number(lastStep(place)), 1);
        else delete place.holder[lastStep(place)];
        return place.steps.slice(0, -1);
    },
    add: ({ path, text, as, at }, draft) => {
        const place = placeAt(draft, path);
        const make = making(draft, place, text);
        if (place.shape?.control !== 'list') {
            if (place.value !== undefined) throw new Refused('alreadyThere', { path });
            put(place, newValueAt(draft, place, make, as));
            return place.steps;
        }
        const items = place.value as unknown[];
        const position = at === undefined ? items.length : within(at, items.length);
        items.splice(position, 0, blankFor(make, place.shape.item, as));
        return [...place.steps, position];
    },
    switch: ({ path, to, text }, draft) => {
        const place = placeAt(draft, path);
        put(place, switched(draft, place, to, text));
        return place.steps;
    },
    duplicate: ({ path }, draft) => {
        const item = itemAt(draft, path);
        const copy = structuredClone(item.value);
        withNewIds(draft, item, copy);
        const position = Number(lastStep(item)) + 1;
        item.holder.splice(position, 0, copy);
        return [...item.steps.slice(0, -1), position];
    },
    move: ({ path, to }, draft) => {
        const item = itemAt(draft, path);
        const position = within(to, item.holder.length - 1);
        item.holder.splice(position, 0, ...item.holder.splice(Number(lastStep(item)), 1));
        return [...item.steps.slice(0, -1), position];
    },
    rename: ({ path, id }, draft) => rename(draft, placeAt(draft, path), id),
};

const carryOut = byKind<Edit, [draft: Draft], PropertyKey[]>(EDITS);

/**
 * Refuses what is no edit: an edit comes from a page or a macro, and may have a kind that is none of these, or
 * that an object answers to all the same, or a path that is no text.
 */
function mustBeAnEdit(edit: Edit): void {
    const given: { kind?: unknown; path?: unknown } = edit ?? {};
    if (typeof given.kind !== 'string' || !Object.hasOwn(EDITS, given.kind)) {
        throw new Refused('unknownEdit', { kind: String(given.kind) });
    }
    if (typeof given.path !== 'string') throw new Refused('unknownPath', { path: String(given.path) });
}

const changedFields = (before: Design, after: Design): string[] =>
    (Object.keys(after) as (keyof Design)[]).filter(
        (field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]),
    );

/**
 * A design with one edit made to it. The design given is left as it was. The result is either a design that parses
 * or the reasons it would not have, and never a design that does not parse.
 */
export function applyEdit(design: Design, edit: Edit): EditResult {
    const description = describeDesignFields();
    const draft: Draft = { description, design: structuredClone(design) };
    let subject: PropertyKey[];
    try {
        mustBeAnEdit(edit);
        mustBeAsSeen(draft, edit);
        subject = carryOut(edit, draft);
    } catch (error) {
        if (!(error instanceof Refused)) throw error;
        const field = typeof edit?.path === 'string' ? edit.path : '';
        return { ok: false, errors: [{ path: [], code: error.code, data: error.data, field }] };
    }
    const parsed = parseDesign(draft.design);
    if (!parsed.ok) {
        const errors = parsed.errors.map((error) => ({
            ...error,
            field: pathOf(description, draft.design, error.path),
        }));
        return { ok: false, errors };
    }
    return {
        ok: true,
        design: parsed.design,
        path: pathOf(description, parsed.design, subject),
        changed: changedFields(design, parsed.design),
    };
}
