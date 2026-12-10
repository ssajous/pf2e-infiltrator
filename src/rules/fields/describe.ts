import { z } from 'zod';
import { type FieldMeta, fieldMeta } from '../schema/field-meta';
import type { Alternative, Choice, Field, FieldContent, FieldDescription, FieldOf, Fields, Kind } from './description';

// Zod's own description of a schema, read here and nowhere else. Checked against zod 4.6.7.
interface Def {
    type: string;
    innerType?: Schema;
    shape?: Record<string, Schema>;
    element?: Schema;
    options?: Schema[];
    discriminator?: string;
    keyType?: Schema;
    valueType?: Schema;
    values?: unknown[];
    checks?: { _zod: { def: { check: string; minimum?: number } } }[];
}
type Schema = Omit<z.ZodType, 'def'> & { def: Def };

/** The key under which everything the editor says sits, below the module's own root key. */
const EDITOR = 'Editor';
const scopeOf = (name: string): string => `${EDITOR}.${name}`;
const DESIGN_SCOPE = scopeOf('Design');

/** A schema without the wrappers that make it optional or give it a default, and what those wrappers said. */
interface Peeled {
    schema: Schema;
    optional: boolean;
    default?: unknown;
    meta: FieldMeta;
}

const WRAPPERS_WITH_DEFAULT = ['default', 'prefault'];

function peel(wrapped: Schema): Peeled {
    const peeled: Peeled = { schema: wrapped, optional: false, meta: {} };
    for (;;) {
        const { schema } = peeled;
        Object.assign(peeled.meta, fieldMeta.get(schema));
        if (schema.def.type === 'optional') peeled.optional = true;
        // What a field holds when it is left out is what the whole schema makes of nothing.
        else if (WRAPPERS_WITH_DEFAULT.includes(schema.def.type)) peeled.default = schema.parse(undefined);
        else return peeled;
        peeled.schema = schema.def.innerType as Schema;
    }
}

const definitionName = (schema: Schema): string | undefined => z.globalRegistry.get(schema)?.id;

/** The values a string field may take, when the schema lists them: one literal or an enum. */
function listedValues(schema: Schema): string[] {
    if (schema.def.type === 'literal') return (schema.def.values ?? []).map(String);
    if (schema.def.type === 'enum') return (schema as unknown as z.ZodEnum).options.map(String);
    throw new Error(`a ${schema.def.type} does not list its values`);
}

function choicesOf(schema: Schema, meta: FieldMeta, stem: string, under: string): Choice[] {
    const labelOf = (value: string) =>
        meta.choiceWords?.[value] ??
        (meta.choiceLabels ? `${meta.choiceLabels}.${value}` : `${stem}.${under}.${value}`);
    return listedValues(schema).map((value) => ({ value, label: labelOf(value) }));
}

/** Whole numbers are bounded by what a number can hold, which is no bound an author needs to be told. */
const bound = (value: number | null): number | undefined =>
    value === null || !Number.isFinite(value) || Math.abs(value) >= Number.MAX_SAFE_INTEGER ? undefined : value;

const fewestItems = (schema: Schema): number =>
    schema.def.checks?.find((check) => check._zod.def.check === 'min_length')?._zod.def.minimum ?? 0;

class Describer {
    readonly definitions: Record<string, Field> = {};

    /** A field at `stem`, the language key its own label and hint hang from. */
    field(wrapped: Schema, stem: string): Field {
        const { schema, optional, meta, ...withDefault } = peel(wrapped);
        const said = { ...(meta.marks && { marks: meta.marks }), ...(meta.starts && { starts: meta.starts }) };
        const base = { label: `${stem}.Label`, hint: `${stem}.Hint`, optional, ...withDefault, ...said };
        const name = definitionName(schema);
        if (name !== undefined) return { ...base, ...this.definition(name, schema, meta) };
        return { ...base, ...this.content(schema, meta, meta.labels ? scopeOf(meta.labels) : stem) };
    }

    private definition(name: string, schema: Schema, meta: FieldMeta): FieldContent {
        if (!(name in this.definitions)) {
            const stem = scopeOf(name);
            // Entered before it is described, so that a shape that contains itself finds itself already there.
            const entry = { label: `${stem}.Label`, hint: `${stem}.Hint`, optional: false } as Field;
            this.definitions[name] = entry;
            Object.assign(entry, this.content(schema, meta, stem));
        }
        return { control: 'definition', name };
    }

    private content(schema: Schema, meta: FieldMeta, stem: string): FieldContent {
        const { def } = schema;
        switch (def.type) {
            case 'string':
                return this.text(schema, meta);
            case 'number': {
                const number = schema as unknown as z.ZodNumber;
                const [min, max] = [bound(number.minValue), bound(number.maxValue)];
                return {
                    control: 'number',
                    integer: number.isInt,
                    ...(min !== undefined && { min }),
                    ...(max !== undefined && { max }),
                };
            }
            case 'boolean':
                return { control: 'toggle' };
            case 'literal':
                return { control: 'constant', value: def.values?.[0] };
            case 'enum':
                return { control: 'choice', choices: choicesOf(schema, meta, stem, 'Choice') };
            case 'array':
                return { ...this.list(schema, stem), ...(meta.groups && { groups: true }) };
            case 'object':
                return { control: 'group', fields: this.fields(def.shape ?? {}, stem) };
            case 'record': {
                const key = peel(def.keyType as Schema);
                const keys = choicesOf(key.schema, key.meta, stem, 'Key');
                return { control: 'byKey', keys, value: this.field(def.valueType as Schema, stem) };
            }
            case 'union':
                return def.discriminator === undefined
                    ? { control: 'oneOf', alternatives: this.alternatives(def.options ?? [], stem) }
                    : this.kindSwitch(def.options ?? [], def.discriminator, stem);
            default:
                throw new Error(`no field is described for a ${def.type} schema, at ${stem}`);
        }
    }

    private text(schema: Schema, meta: FieldMeta): FieldContent {
        if (meta.ownId !== undefined) return { control: 'id', owner: meta.ownId };
        if (meta.pointsAt !== undefined) return { control: 'pointer', to: [...meta.pointsAt] };
        if (meta.optionOf !== undefined) return { control: 'optionPointer', element: meta.optionOf };
        const required = ((schema as unknown as z.ZodString).minLength ?? 0) > 0;
        return { control: 'text', form: meta.text ?? 'line', required };
    }

    private fields(shape: Record<string, Schema>, stem: string, names = Object.keys(shape)): Fields {
        return Object.fromEntries(names.map((name) => [name, this.field(shape[name], `${stem}.${name}`)]));
    }

    private list(schema: Schema, stem: string): FieldContent {
        const item = this.field(schema.def.element as Schema, stem);
        const keyed = this.ownerOfId(item);
        return { control: 'list', item, min: fewestItems(schema), ...(keyed !== undefined && { keyed }) };
    }

    /** What the items of a list are, when they carry an id of their own. */
    private ownerOfId(item: Field): FieldOf<'id'>['owner'] | undefined {
        const described = item.control === 'definition' ? this.definitions[item.name] : item;
        const fields =
            described.control === 'group'
                ? described.fields
                : described.control === 'kindSwitch'
                  ? described.shared
                  : {};
        const id = Object.values(fields).find((field) => field.control === 'id');
        return id?.control === 'id' ? id.owner : undefined;
    }

    // A form tells the alternatives apart by the control each one is, so no two may be the same control.
    private alternatives(options: Schema[], stem: string): Alternative[] {
        const alternatives = options.map((option) => {
            const field = this.field(option, stem);
            return { label: `${stem}.As.${field.control}`, field };
        });
        if (new Set(alternatives.map(({ label }) => label)).size < alternatives.length) {
            throw new Error(`two alternatives at ${stem} are the same control and cannot be told apart`);
        }
        return alternatives;
    }

    private kindSwitch(options: Schema[], discriminator: string, stem: string): FieldContent {
        const shapes = options.map((option) => option.def.shape ?? {});
        // A field is shared when every kind has the very same schema for it.
        const shared = Object.keys(shapes[0]).filter(
            (name) => name !== discriminator && shapes.every((shape) => shape[name] === shapes[0][name]),
        );
        const own = (shape: Record<string, Schema>) =>
            Object.keys(shape).filter((name) => name !== discriminator && !shared.includes(name));
        const kinds = shapes.flatMap((shape) => {
            const tag = peel(shape[discriminator]);
            return choicesOf(tag.schema, tag.meta, stem, 'Kind').map(({ value, label }): Kind => ({
                kind: value,
                label,
                fields: this.fields(shape, `${stem}.${value}`, own(shape)),
            }));
        });
        const defaultKind = shapes
            .map((shape) => peel(shape[discriminator]).default)
            .find((kind) => kind !== undefined);
        return {
            control: 'kindSwitch',
            discriminator,
            shared: this.fields(shapes[0], stem, shared),
            kinds,
            ...(typeof defaultKind === 'string' && { defaultKind }),
        };
    }
}

/** Describes every field of a schema whose top level is an object. */
export function describeFields(schema: z.ZodType): FieldDescription {
    const describer = new Describer();
    const root = describer.field(schema as Schema, DESIGN_SCOPE);
    if (root.control !== 'group') throw new Error('only an object schema has fields to describe');
    return { root, definitions: describer.definitions };
}
