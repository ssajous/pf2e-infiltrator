import { z } from 'zod';
import { idSchema, nameSchema, requiredTextSchema, textSchema } from './common';

const edgePointShape = {
    name: nameSchema,
    playerText: textSchema,
    gmTruth: textSchema,
    /** `targets` are the obstacles and complications it may be spent on. None listed leaves it to the text. */
    restriction: z.strictObject({ text: requiredTextSchema, targets: z.array(idSchema).default([]) }).optional(),
};

/**
 * An Edge Point by kind. `good` works as the rules say (GM Core pg. 196 to 199, Edge Points,
 * https://2e.aonprd.com/Rules.aspx?ID=3070). Every other kind is poisoned and looks the same to players: a `dud`
 * does nothing, a `cursed` one turns the check into a critical failure, and a `leaky` one costs hidden Awareness
 * Points, which is why only a leaky one says how many and when.
 */
function edgePointOfAnyKind<Extra extends z.ZodRawShape>(extra: Extra) {
    return z.discriminatedUnion('kind', [
        z.strictObject({ ...extra, ...edgePointShape, kind: z.enum(['good', 'dud', 'cursed']).default('good') }),
        z.strictObject({
            ...extra,
            ...edgePointShape,
            kind: z.literal('leaky'),
            hiddenAp: z.strictObject({ amount: z.int(), when: z.enum(['gained', 'spent']) }),
        }),
    ]);
}

/** An Edge Point as an effect grants it and as a run holds it. */
export const edgePointSchema = edgePointOfAnyKind({}).meta({ id: 'EdgePoint' });
export type EdgePoint = z.infer<typeof edgePointSchema>;

export const libraryEdgePointSchema = edgePointOfAnyKind({ id: idSchema });
export type LibraryEdgePoint = z.infer<typeof libraryEdgePointSchema>;
