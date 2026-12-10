import { isSuccess } from '../../../rules/core-results';
import { degreeSchema } from '../../../rules/schema/common';
import type { Design } from '../../../rules/schema/design';
import type { ImprovisedEffects } from '../../../rules/schema/improvised';
import type { Fields } from '../../../rules/events';
import { type GmViewInput, type PcChip, pickedMember } from './input';

export interface ImprovisedRow {
    id: string;
    name: string;
    /** What it counts toward; absent for a tally only. */
    objectiveName?: string;
    tally: { successes: number; failures: number };
    effects: ImprovisedEffects;
    pcs: PcChip[];
}

/** The objectives an improvised check can count toward: those whose completion counts IP. */
export const ipTargetObjectives = (design: Design) =>
    design.objectives.filter(({ completion }) => completion.kind === 'ipTarget');

/** Checks the GM has not removed, in the order they were made, with their tally and the PC chips. */
export function improvisedModel(input: GmViewInput): ImprovisedRow[] {
    return input.state.improvised
        .filter(({ removed }) => !removed)
        .map(({ id, name, objective, effects, tally }) => {
            const picked = pickedMember(input.members, input.pickedPcs, id);
            const successes = degreeSchema.options.filter(isSuccess).reduce((sum, degree) => sum + tally[degree], 0);
            const objectiveName = input.design.objectives.find((candidate) => candidate.id === objective)?.name;
            return {
                id,
                name,
                ...(objectiveName && { objectiveName }),
                tally: { successes, failures: degreeSchema.options.reduce((sum, d) => sum + tally[d], 0) - successes },
                effects,
                pcs: input.members.map((member) => ({
                    id: member.id,
                    name: member.name,
                    picked: member.id === picked,
                })),
            };
        });
}

/** What the improvised check form sends: FormDataExtended's object. */
type ImprovisedForm = Record<string, unknown>;

/** The form's name for one number of one degree. The dialog template and the reader share it. */
export const effectFieldName = (kind: 'ip' | 'ap', degree: string): string => `${kind}-${degree}`;

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** A count from a number field: a blank, negative or fractional entry is read as the nearest count, never as a failure. */
const countOf = (value: unknown): number => {
    const number = typeof value === 'number' ? value : Number(text(value));
    return Number.isFinite(number) ? Math.max(0, Math.trunc(number)) : 0;
};

/**
 * The event fields for an improvised check from its form, or undefined when it has no name. With no objective the
 * check is a tally only, so it earns no IP whatever the IP fields hold.
 */
export function improvisedFormFields(form: ImprovisedForm, id: string): Fields<'improvisedCheck'> | undefined {
    const name = text(form.name);
    if (!name) return undefined;
    const objective = text(form.objective) || undefined;
    const effects = Object.fromEntries(
        degreeSchema.options.map((degree) => [
            degree,
            {
                ip: objective ? countOf(form[effectFieldName('ip', degree)]) : 0,
                ap: countOf(form[effectFieldName('ap', degree)]),
            },
        ]),
    ) as ImprovisedEffects;
    return { check: id, name, ...(objective && { objective }), effects };
}
