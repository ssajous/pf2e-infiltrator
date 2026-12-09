import { z } from 'zod';

/** A registry of kinds: each entry is the fields that kind carries besides `kind` itself. */
type KindShapes = Record<string, z.ZodRawShape>;

type KindSchemas<Shared extends z.ZodRawShape, Shapes extends KindShapes> = {
    [Kind in keyof Shapes & string]: z.ZodObject<Shared & Shapes[Kind] & { kind: z.ZodLiteral<Kind> }, z.core.$strict>;
}[keyof Shapes & string];

/** The union of a registry's kinds, told apart by `kind`, where every kind also carries the `shared` fields. */
export function kindUnionWith<Shared extends z.ZodRawShape, Shapes extends KindShapes>(
    shared: Shared,
    shapes: Shapes,
): z.ZodDiscriminatedUnion<KindSchemas<Shared, Shapes>[]> {
    const schemas = Object.entries(shapes).map(([kind, shape]) =>
        z.strictObject({ ...shared, kind: z.literal(kind), ...shape }),
    );
    return z.discriminatedUnion('kind', schemas as never) as never;
}

const NOTHING_SHARED = {};

/** The union of a registry's kinds, told apart by `kind`. Adding a kind is adding one registry entry. */
export function kindUnion<Shapes extends KindShapes>(shapes: Shapes) {
    return kindUnionWith(NOTHING_SHARED, shapes);
}

type Kinded = { kind: string };

/** One handler for each kind of a union. A kind without a handler does not compile. */
type KindHandlers<Union extends Kinded, Args extends unknown[], Result> = {
    [Kind in Union['kind']]: (value: Extract<Union, { kind: Kind }>, ...args: Args) => Result;
};

/** Turns per-kind handlers into one function over the whole union. */
export function byKind<Union extends Kinded, Args extends unknown[], Result>(
    handlers: KindHandlers<Union, Args, Result>,
): (value: Union, ...args: Args) => Result {
    // TypeScript cannot follow that the handler picked by a value's kind is the one typed for that value.
    const handlerOf = handlers as unknown as Record<string, (value: Union, ...args: Args) => Result>;
    return (value, ...args) => handlerOf[value.kind](value, ...args);
}
