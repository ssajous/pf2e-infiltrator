import { z } from 'zod';
import { DEFINITIONS } from './definitions';
import { longTextSchema, nameSchema, ownIdSchema, pointerTo, requiredTextSchema } from './common';
import { fieldMeta } from './field-meta';

const EDGE_POINT = DEFINITIONS.edgePoint;

const edgePointShape = {
    name: nameSchema,
    playerText: longTextSchema,
    gmTruth: longTextSchema,
    /**
     * `targets` are what it may be spent on. None listed leaves it to the text. An Edge Point is spent on a check to
     * overcome an obstacle or a complication (GM Core pg. 196 to 199, https://2e.aonprd.com/Rules.aspx?ID=3070), so
     * those are what a restriction can name.
     */
    restriction: z
        .strictObject({
            text: requiredTextSchema,
            targets: z.array(pointerTo('obstacle', 'complication')).default([]),
        })
        .optional(),
};

/** The kinds of Edge Point have their words already, where the GM view names them. */
const KIND_WORDS = { choiceLabels: 'GmView.EdgePoints.Kind' };

/**
 * An Edge Point by kind. `good` works as the rules say (GM Core pg. 196 to 199, Edge Points,
 * https://2e.aonprd.com/Rules.aspx?ID=3070). Every other kind is poisoned and looks the same to players: a `dud`
 * does nothing, a `cursed` one turns the check into a critical failure, and a `leaky` one costs hidden Awareness
 * Points, which is why only a leaky one says how many and when.
 */
function edgePointOfAnyKind<Extra extends z.ZodRawShape>(extra: Extra) {
    return z.discriminatedUnion('kind', [
        z.strictObject({
            ...extra,
            ...edgePointShape,
            kind: z.enum(['good', 'dud', 'cursed']).register(fieldMeta, KIND_WORDS).default('good'),
        }),
        z.strictObject({
            ...extra,
            ...edgePointShape,
            kind: z.literal('leaky').register(fieldMeta, KIND_WORDS),
            hiddenAp: z.strictObject({
                amount: z.int(),
                when: z.enum(['gained', 'spent']).register(fieldMeta, { choiceLabels: 'GmView.EdgePoints.When' }),
            }),
        }),
    ]);
}

/** An Edge Point as an effect grants it and as a run holds it. */
export const edgePointSchema = edgePointOfAnyKind({}).meta({ id: EDGE_POINT });
export type EdgePoint = z.infer<typeof edgePointSchema>;

/** A library entry is an Edge Point with an id, so its fields are labelled as an Edge Point's are. */
export const libraryEdgePointSchema = edgePointOfAnyKind({ id: ownIdSchema('edgePoint') }).register(fieldMeta, {
    labels: EDGE_POINT,
});
export type LibraryEdgePoint = z.infer<typeof libraryEdgePointSchema>;
