import { type EdgePoint, edgePointSchema } from '../../../rules/schema/edge-points';

/** What the quick-create form sends: FormDataExtended's object, so text, numbers and booleans. */
export type QuickCreateForm = Record<string, unknown>;

export interface QuickCreated {
    edgePoint: EdgePoint;
    /** The PC to hold it, when one was picked. */
    holder?: string;
    /** Also write it to the design's library. */
    save: boolean;
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

// FormDataExtended gives an empty number field as null.
const isBlank = (value: unknown): boolean =>
    value === null || value === undefined || (text(value) === '' && typeof value !== 'number');

/** The kind a form asks for: good, or the poison it picked (cursed when none is picked, spec section 10). */
function kindOf(form: QuickCreateForm, poisoned: boolean): EdgePoint['kind'] {
    if (!poisoned) return 'good';
    const kind = text(form.kind);
    return kind === 'dud' || kind === 'leaky' ? kind : 'cursed';
}

/**
 * An Edge Point from the quick-create form, or undefined when the form is not enough for one (no name, or a leaky one
 * with no hidden AP). Only the name is needed; everything else is optional.
 */
export function quickCreated(form: QuickCreateForm, poisoned: boolean): QuickCreated | undefined {
    const kind = kindOf(form, poisoned);
    const restriction = text(form.restriction);
    const amount = isBlank(form.hiddenAp) ? Number.NaN : Number(form.hiddenAp);
    const raw = {
        name: text(form.name),
        playerText: text(form.playerText),
        gmTruth: text(form.gmTruth),
        kind,
        ...(restriction && { restriction: { text: restriction } }),
        ...(kind === 'leaky' && { hiddenAp: { amount, when: text(form.when) === 'gained' ? 'gained' : 'spent' } }),
    };
    const parsed = edgePointSchema.safeParse(raw);
    // A leaky Edge Point that costs nothing is not leaky.
    if (!parsed.success || (parsed.data.kind === 'leaky' && parsed.data.hiddenAp.amount < 1)) return undefined;
    const holder = text(form.holder);
    return { edgePoint: parsed.data, ...(holder && { holder }), save: form.save === true };
}
