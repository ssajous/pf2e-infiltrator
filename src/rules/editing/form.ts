import { describeDesignFields } from '../fields';
import type { Choice, Field, FieldDescription, FieldOf } from '../fields/description';
import { alternativeFor, fieldsOf, kindOf, shapeOf } from '../fields/walk';
import type { Design } from '../schema/design';
import type { IdOwner } from '../schema/field-meta';
import { type Owned, owned } from '../fields/own-ids';
import { type PointerChoice, choicesAmong } from './choices';
import { type FieldPath, type Place, isPosition, joinPath, locate, seenAt, segmentsOf } from './paths';

type Plain = Record<string, unknown>;
type Leaf = 'text' | 'number' | 'toggle' | 'choice' | 'constant' | 'id' | 'pointer' | 'optionPointer';
type LeafField = { [Control in Leaf]: FieldOf<Control> }[Leaf];

/** What every part of a form says: where it is, its words, and whether its value is there. */
interface FormBase {
    path: FieldPath;
    label: string;
    hint: string;
    optional: boolean;
    /** What the form saw here. An edit that hands it back as `seen` is refused when the design has moved on. */
    seen: string;
    /** The shape described once that this value has: `Condition`, `Effect`, `Dc`, `ScaledNumber` and so on. */
    definition?: string;
    /** For a value with alternatives: the controls it can be, and the one it is now. `switch` changes it. */
    alternatives?: Choice[];
    alternative?: string;
}

/**
 * A field of a design with the value it has now, ready to draw. It is the description resolved against the design:
 * the kind a kind-switched value is, the alternative a value takes, the items a list has, what a pointer can be
 * set to. `absent` is an optional field that is left out, which `add` creates.
 */
export type FormNode = FormBase &
    (
        | { control: 'absent' }
        | (Omit<LeafField, keyof FormBase | 'default'> & { value: unknown; pointsAt?: PointerChoice[] })
        | { control: 'list'; min: number; keyed?: IdOwner; items: FormNode[]; kinds?: Choice[] }
        | { control: 'group'; fields: Record<string, FormNode> }
        | { control: 'kindSwitch'; kind: string; kinds: Choice[]; fields: Record<string, FormNode> }
        | { control: 'byKey'; keys: Choice[]; entries: Record<string, FormNode> }
    );

// What a field says that a form does not draw from: what every field says, and what only the rules read.
const SAID_BY_EVERY_FIELD = ['label', 'hint', 'optional', 'default', 'marks', 'starts'];

/** What a leaf says about its own control, which the form passes on as it is. */
const withoutBase = (leaf: LeafField) =>
    Object.fromEntries(Object.entries(leaf).filter(([key]) => !SAID_BY_EVERY_FIELD.includes(key))) as Omit<
        LeafField,
        keyof FormBase | 'default'
    >;

const kindChoices = ({ kinds }: FieldOf<'kindSwitch'>): Choice[] =>
    kinds.map(({ kind, label }) => ({ value: kind, label }));

/** Where the form is in the design: the path so far, and the item it reached by position, if it reached one. */
interface At {
    path: FieldPath;
    anchor?: unknown;
}

class Former {
    private everything?: Owned[];

    constructor(
        private readonly description: FieldDescription,
        private readonly design: Design,
    ) {}

    /** Everything a pointer could point at, looked up once for the whole form. */
    private get owned(): Owned[] {
        this.everything ??= owned(this.design);
        return this.everything;
    }

    node(field: Field, value: unknown, at: At, beside?: Place['beside']): FormNode {
        const { label, hint, optional } = field;
        const { path } = at;
        const seen = seenAt({ anchor: at.anchor, value });
        const base: FormBase = { path, label, hint, optional, seen, ...this.behind(field, value) };
        const shape = value === undefined ? undefined : shapeOf(this.description, field, value);
        if (!shape) return { ...base, control: 'absent' };
        const inside = (name: string | number): At => ({ ...at, path: joinPath(path, name) });
        switch (shape.control) {
            case 'list': {
                const entries = value as unknown[];
                const segments = segmentsOf(this.description, shape, entries);
                const items = entries.map((entry, position) => {
                    const anchored = at.anchor === undefined && isPosition(shape, segments[position]);
                    return this.node(shape.item, entry, {
                        ...inside(segments[position]),
                        ...(anchored && { anchor: entry }),
                    });
                });
                const kinds = this.itemKinds(shape.item);
                const { min, keyed } = shape;
                return { ...base, control: 'list', min, ...(keyed && { keyed }), items, ...(kinds && { kinds }) };
            }
            case 'byKey': {
                const entries = shape.keys.map(({ value: key }) => [
                    key,
                    this.node(shape.value, (value as Plain)[key], inside(key)),
                ]);
                return { ...base, control: 'byKey', keys: shape.keys, entries: Object.fromEntries(entries) };
            }
            case 'group':
            case 'kindSwitch': {
                const holder = value as Plain;
                const beside = { fields: fieldsOf(shape, holder), value: holder };
                const fields = Object.entries(beside.fields).map(([name, inner]) => [
                    name,
                    this.node(inner, holder[name], inside(name), beside),
                ]);
                if (shape.control === 'group') return { ...base, control: 'group', fields: Object.fromEntries(fields) };
                const kind = kindOf(shape, holder) ?? '';
                return {
                    ...base,
                    control: 'kindSwitch',
                    kind,
                    kinds: kindChoices(shape),
                    fields: Object.fromEntries(fields),
                };
            }
            default: {
                const content = withoutBase(shape as LeafField);
                const isPointer = shape.control === 'pointer' || shape.control === 'optionPointer';
                const pointsAt = isPointer ? choicesAmong(this.owned, shape, beside) : undefined;
                return { ...base, ...content, value, ...(pointsAt && { pointsAt }) };
            }
        }
    }

    /** What a declared field leads through to reach the value: a named definition, and alternatives. */
    private behind(field: Field, value: unknown): Partial<FormBase> {
        if (field.control === 'definition') {
            return { definition: field.name, ...this.behind(this.description.definitions[field.name], value) };
        }
        if (field.control !== 'oneOf') return {};
        const alternatives = field.alternatives.map(({ label, field: inner }) => ({ value: inner.control, label }));
        const now = value === undefined ? undefined : alternativeFor(this.description, field, value);
        const inner = now ? this.behind(now.field, value) : {};
        return { ...inner, alternatives, ...(now && { alternative: now.field.control }) };
    }

    /** The kinds a new item of a list can be, when its items are kind-switched. */
    private itemKinds(item: Field): Choice[] | undefined {
        const declared = item.control === 'definition' ? this.description.definitions[item.name] : item;
        return declared.control === 'kindSwitch' ? kindChoices(declared) : undefined;
    }
}

/**
 * The form for the value at a path, with everything in it. None when the design has no such place. With no path it
 * is the form of the whole design. Its cost grows with what it shows, so ask for the part or the element on screen.
 */
export function formAt(design: Design, path: FieldPath = ''): FormNode | undefined {
    const description = describeDesignFields();
    const place = locate(description, design, path);
    if (!place) return undefined;
    const at = { path, ...(place.anchor !== undefined && { anchor: place.anchor }) };
    return new Former(description, design).node(place.field, place.value, at, place.beside);
}
