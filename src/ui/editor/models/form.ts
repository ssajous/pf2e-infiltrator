import { dcForParty } from '../../../rules/dc';
import type { Choice, FieldOf, FieldPath, FormNode, PointerChoice } from '../../../rules/editing';
import type { Party } from '../../../rules/party';
import type { Dc } from '../../../rules/schema/checks';
import type { IdOwner } from '../../../rules/schema/field-meta';
import { type EditorWords, UI, systemListOf } from './words';

/** One value a select offers. */
export interface Option {
    value: string;
    label: string;
    selected: boolean;
}

/** What the form needs to know beyond the design. */
export interface FormContext {
    words: EditorWords;
    /** Why the last edit was refused, by the field each reason is about. */
    errors: ReadonlyMap<FieldPath, string[]>;
    /** What the GM tried to put in a field that was refused, drawn again so that it is not lost. */
    attempts: ReadonlyMap<FieldPath, unknown>;
    /** The ids of elements the design checker has something to say about. */
    warned: ReadonlySet<string>;
    /** Lists the navigation column shows, drawn here as links to their elements. */
    navigated: ReadonlySet<FieldPath>;
    /** What has a name, which the GM gives a new one of first so that its id is made from it. */
    named: ReadonlySet<IdOwner>;
    /** The party a level-based DC is worked out for, and whether there is one at all. */
    party: Party;
    partyFound: boolean;
    /** A page-unique element id for a field, so that focus comes back to it after the form is drawn again. */
    domId(path: FieldPath): string;
}

/** How much of a row a field takes: a short value, a line of text, or the whole row. */
export type Span = 1 | 2 | 4;

interface ViewBase {
    path: FieldPath;
    domId: string;
    label: string;
    hint?: string;
    errors: string[];
    span: Span;
    /** An optional field that is there can be taken away again. */
    removable: boolean;
    /** What the form showed for this field, handed back with an edit so that a stale one can be told apart. */
    token?: string;
    /** For a value that can take several forms: the forms, and which one it has. */
    alternatives?: Option[];
    /** Drawn without its own label, inside something that already names it. */
    bare?: boolean;
}

export interface TextView extends ViewBase {
    partial: 'text';
    value: string;
    form: 'line' | 'long' | 'rich' | 'image';
    required: boolean;
    /** Rich text as Foundry shows it, filled in by the sheet, which can enrich it. */
    enriched?: string;
}

export interface ItemView {
    path: FieldPath;
    domId: string;
    title: string;
    /** Where it is in its list, which a move counts from. */
    position: number;
    first: boolean;
    last: boolean;
    removable: boolean;
    /** An element or option, which has an id that others may point at. */
    keyed: boolean;
    warned: boolean;
    token?: string;
    field: FieldView;
}

export interface LinkView {
    path: FieldPath;
    title: string;
    warned: boolean;
}

export type FieldView = ViewBase &
    (
        | Omit<TextView, keyof ViewBase>
        | { partial: 'number'; value: string; min?: number; max?: number; step: string }
        | { partial: 'toggle'; checked: boolean }
        | { partial: 'choice' | 'pointer'; options: Option[] }
        | { partial: 'constant'; value: string }
        | { partial: 'id'; value: string }
        | { partial: 'absent' }
        | { partial: 'group'; fields: FieldView[] }
        | { partial: 'kind-switch' | 'condition' | 'effect'; kinds: Option[]; fields: FieldView[] }
        | { partial: 'dc'; kinds: Option[]; fields: FieldView[]; resolved: string }
        | { partial: 'scaled-number'; inner: FieldView }
        | { partial: 'by-key'; entries: FieldView[] }
        | { partial: 'list'; items: ItemView[]; named: boolean; addKinds?: Option[] }
        | { partial: 'links'; links: LinkView[]; named: boolean; addKinds?: Option[] }
    );

type Node<Control extends FormNode['control']> = Extract<FormNode, { control: Control }>;
type LeafControl = 'text' | 'number' | 'toggle' | 'choice' | 'constant' | 'id' | 'pointer' | 'optionPointer';
type Leaf = Node<LeafControl>;

/**
 * A leaf as its control describes it. The form's leaf type keeps only what every leaf has in common, so the
 * fields of one control are read through this.
 */
type LeafOf<Control extends LeafControl> = FieldOf<Control> & { value: unknown };
const leafOf = <Control extends LeafControl>(node: Leaf): LeafOf<Control> => node as unknown as LeafOf<Control>;

/** The token a form node carries for an edit of it, when the rules give one. */
const tokenOf = (node: FormNode): string | undefined =>
    'token' in node && node.token !== undefined ? String(node.token) : undefined;

const asText = (value: unknown): string => (value === undefined || value === null ? '' : String(value));

function choiceOptions(choices: Choice[], current: unknown, words: EditorWords): Option[] {
    const list = systemListOf(choices.map(({ value }) => value));
    return choices.map(({ value, label }) => ({
        value,
        label: list ? words.system(list, value) : words.text(label),
        selected: value === current,
    }));
}

/** An element as a pointer offers it: its name, and its id when that says something more. */
const pointerLabel = ({ id, name }: PointerChoice): string => (name === id ? id : `${name} (${id})`);

function pointerOptions(choices: PointerChoice[], current: unknown, words: EditorWords): Option[] {
    const options = choices.map((choice) => ({
        value: choice.id,
        label: pointerLabel(choice),
        selected: choice.id === current,
    }));
    // A pointer at nothing says so rather than seeming to point at the first element offered.
    const dangling = typeof current === 'string' && !choices.some(({ id }) => id === current);
    return dangling
        ? [{ value: current, label: words.format(`${UI}.Missing`, { id: current }), selected: true }, ...options]
        : options;
}

/** The DC a form node holds, as the rules read a DC. */
function dcOf(node: Node<'kindSwitch'>): Dc {
    const values = Object.entries(node.fields).flatMap(([name, field]) =>
        'value' in field ? [[name, field.value]] : [],
    );
    return { kind: node.kind, ...Object.fromEntries(values) } as Dc;
}

function resolvedDc(node: Node<'kindSwitch'>, context: FormContext): string {
    const dc = dcForParty(dcOf(node), context.party);
    const key = context.partyFound ? 'DcForParty' : 'DcWithoutParty';
    return context.words.format(`${UI}.${key}`, { dc, level: context.party.level });
}

/** The widget a shape described once has of its own, by the name the description gives it. */
const DEFINITION_PARTIALS: Record<string, 'dc' | 'scaled-number' | 'condition' | 'effect'> = {
    Dc: 'dc',
    ScaledNumber: 'scaled-number',
    Condition: 'condition',
    Effect: 'effect',
};

const SHORT: FieldView['partial'][] = ['number', 'toggle', 'choice', 'pointer', 'constant', 'id', 'absent'];

function spanOf(view: Pick<FieldView, 'partial'>): Span {
    if (view.partial === 'text') return 2;
    return SHORT.includes(view.partial) ? 1 : 4;
}

class FormViews {
    constructor(private readonly context: FormContext) {}

    field(node: FormNode, bare = false): FieldView {
        const { words, errors } = this.context;
        const hint = words.optional(node.hint);
        const token = tokenOf(node);
        const base = {
            path: node.path,
            domId: this.context.domId(node.path),
            label: words.text(node.label),
            errors: errors.get(node.path) ?? [],
            removable: node.optional && node.control !== 'absent',
            ...(hint !== undefined && { hint }),
            ...(token !== undefined && { token }),
            ...(node.alternatives && { alternatives: this.alternatives(node) }),
            ...(bare && { bare }),
        };
        const content = this.content(node);
        const span = this.isScaled(node) ? 2 : spanOf(content);
        return { ...base, span, ...content } as FieldView;
    }

    private isScaled(node: FormNode): boolean {
        return node.definition !== undefined && DEFINITION_PARTIALS[node.definition] === 'scaled-number';
    }

    private alternatives(node: FormNode): Option[] {
        const { words } = this.context;
        return (node.alternatives ?? []).map(({ value, label }) => ({
            value,
            label: words.text(label),
            selected: value === node.alternative,
        }));
    }

    private content(node: FormNode) {
        const special = node.definition === undefined ? undefined : DEFINITION_PARTIALS[node.definition];
        if (special === 'scaled-number')
            return { partial: special, inner: this.field({ ...node, definition: undefined }, true) };
        switch (node.control) {
            case 'absent':
                return { partial: 'absent' as const };
            case 'list':
                return this.list(node);
            case 'group':
                return { partial: 'group' as const, fields: this.fields(node.fields) };
            case 'kindSwitch':
                return this.kindSwitch(node, special);
            case 'byKey':
                return { partial: 'by-key' as const, entries: this.entries(node) };
            default:
                return this.leaf(node);
        }
    }

    /** Each entry of a field keyed by a fixed set of keys, labelled by its key, and taken away as a whole. */
    private entries(node: Node<'byKey'>): FieldView[] {
        return node.keys.map(({ value, label }) => {
            const entry = node.entries[value];
            // Every entry may be left out, whatever its own field says.
            return {
                ...this.field(entry),
                label: this.context.words.text(label),
                removable: entry.control !== 'absent',
            };
        });
    }

    private fields(fields: Record<string, FormNode>): FieldView[] {
        return Object.values(fields).map((field) => this.field(field));
    }

    private kindSwitch(node: Node<'kindSwitch'>, special: string | undefined) {
        const kinds = choiceOptions(node.kinds, node.kind, this.context.words);
        const fields = this.fields(node.fields);
        if (special === 'dc')
            return { partial: 'dc' as const, kinds, fields, resolved: resolvedDc(node, this.context) };
        const partial: 'kind-switch' | 'condition' | 'effect' =
            special === 'condition' || special === 'effect' ? special : 'kind-switch';
        return { partial, kinds, fields };
    }

    private list(node: Node<'list'>) {
        const addKinds = node.kinds && choiceOptions(node.kinds, node.kinds[0]?.value, this.context.words);
        const named = node.keyed !== undefined && this.context.named.has(node.keyed);
        const extra = { named, ...(addKinds && { addKinds }) };
        if (this.context.navigated.has(node.path)) {
            const links = node.items.map((item, position) => ({
                path: item.path,
                title: itemTitle(item, position, this.context.words),
                warned: this.warnedItem(item),
            }));
            return { partial: 'links' as const, links, ...extra };
        }
        const items = node.items.map((item, position) => this.item(node, item, position));
        return { partial: 'list' as const, items, ...extra };
    }

    private item(list: Node<'list'>, item: FormNode, position: number): ItemView {
        const token = tokenOf(item);
        return {
            path: item.path,
            domId: this.context.domId(item.path),
            title: itemTitle(item, position, this.context.words),
            position,
            first: position === 0,
            last: position === list.items.length - 1,
            removable: list.items.length > list.min,
            keyed: list.keyed !== undefined,
            warned: this.warnedItem(item),
            ...(token !== undefined && { token }),
            field: this.field(item, true),
        };
    }

    private warnedItem(item: FormNode): boolean {
        const id = ownIdOf(item);
        return id !== undefined && this.context.warned.has(id);
    }

    private leaf(node: Leaf) {
        const { words, attempts } = this.context;
        const value = attempts.has(node.path) ? attempts.get(node.path) : node.value;
        switch (node.control) {
            case 'text': {
                const { form, required } = leafOf<'text'>(node);
                return { partial: 'text' as const, value: asText(value), form, required };
            }
            case 'number': {
                const { integer, min, max } = leafOf<'number'>(node);
                return {
                    partial: 'number' as const,
                    value: asText(value),
                    step: integer ? '1' : 'any',
                    ...(min !== undefined && { min }),
                    ...(max !== undefined && { max }),
                };
            }
            case 'toggle':
                return { partial: 'toggle' as const, checked: value === true };
            case 'choice':
                return {
                    partial: 'choice' as const,
                    options: choiceOptions(leafOf<'choice'>(node).choices, value, words),
                };
            case 'constant':
                return { partial: 'constant' as const, value: asText(value) };
            case 'id':
                return { partial: 'id' as const, value: asText(value) };
            case 'pointer':
            case 'optionPointer':
                return { partial: 'pointer' as const, options: pointerOptions(node.pointsAt ?? [], value, words) };
        }
    }
}

/** The id of the element or option a form node is, when it is one. */
function ownIdOf(node: FormNode): string | undefined {
    if (node.control !== 'group' && node.control !== 'kindSwitch') return undefined;
    const id = Object.values(node.fields).find((field) => field.control === 'id');
    return id && 'value' in id ? asText(id.value) : undefined;
}

/** Every element and option id inside a form node, its own included. */
export function idsInside(node: FormNode): string[] {
    const own = node.control === 'id' ? [asText(node.value)] : [];
    const children =
        node.control === 'group' || node.control === 'kindSwitch'
            ? Object.values(node.fields)
            : node.control === 'list'
              ? node.items
              : node.control === 'byKey'
                ? Object.values(node.entries)
                : [];
    return [...own, ...children.flatMap(idsInside)];
}

/** A form node ready to draw: every control in it with its words, value, errors and warnings. */
export const fieldView = (node: FormNode, context: FormContext, bare = false): FieldView =>
    new FormViews(context).field(node, bare);

/**
 * What an item of a list is called, as the form and the navigation both show it: an element by its name or label,
 * else its id; anything else by its kind, else its place in the list.
 */
export function itemTitle(item: FormNode, position: number, words: EditorWords): string {
    const id = ownIdOf(item);
    if (id !== undefined) return nameOf(item) ?? id;
    if (item.control === 'kindSwitch') {
        return choiceOptions(item.kinds, item.kind, words).find(({ selected }) => selected)?.label ?? item.kind;
    }
    return words.format(`${UI}.Item`, { position: position + 1 });
}

/** An element's name or label: the text it cannot be without. */
function nameOf(item: FormNode): string | undefined {
    const fields = item.control === 'group' || item.control === 'kindSwitch' ? Object.values(item.fields) : [];
    const name = fields.find(
        (field) => field.control === 'text' && leafOf<'text'>(field).required && asText(field.value) !== '',
    );
    return name && 'value' in name ? asText(name.value) : undefined;
}

/** Every view inside a view, its own included, for what the sheet fills in afterwards. */
export function allViews(view: FieldView): FieldView[] {
    const inside: FieldView[] = (() => {
        switch (view.partial) {
            case 'group':
            case 'kind-switch':
            case 'condition':
            case 'effect':
            case 'dc':
                return view.fields;
            case 'scaled-number':
                return [view.inner];
            case 'by-key':
                return view.entries;
            case 'list':
                return view.items.map(({ field }) => field);
            default:
                return [];
        }
    })();
    return [view, ...inside.flatMap(allViews)];
}

/** Every widget a field is drawn with, each a template the sheet loads. A widget left out does not compile. */
const WIDGETS: Record<FieldView['partial'], true> = {
    text: true,
    number: true,
    toggle: true,
    choice: true,
    pointer: true,
    constant: true,
    id: true,
    absent: true,
    group: true,
    'kind-switch': true,
    condition: true,
    effect: true,
    dc: true,
    'scaled-number': true,
    'by-key': true,
    list: true,
    links: true,
};

export const FIELD_PARTIALS = Object.keys(WIDGETS) as FieldView['partial'][];
