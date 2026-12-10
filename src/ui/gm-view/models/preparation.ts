import { type ResultLine, authoredResults, automaticTip, resultTips, withAutomaticTip } from './results';
import type { ActivityState } from '../../../rules/reducer/state';
import type { Degree } from '../../../rules/schema/common';
import type { Activity } from '../../../rules/schema/preparation';
import { rollsSecret } from '../../../rules/secret';
import { type GmViewInput, type PcChip, pickedMember } from './input';
import { type NameOf, nameLookup } from './names';
import { type OptionRow, optionRows } from './options';
import { type ShowControl, showControl } from './show';

interface ActivityResultRow {
    pcName?: string;
    /** What was really rolled. */
    degree: Degree;
    /** What the players are shown. */
    shown: Degree;
    faked: boolean;
}

interface ActivityRow {
    id: string;
    name: string;
    /** The compendium entry that holds the rules text. */
    uuid?: string;
    /** Its rolls are secret checks. */
    secret: boolean;
    /** Left off the players' Preparation card. */
    hidden: boolean;
    cost: string;
    requirementText: string;
    available: boolean;
    unavailable?: ActivityState['unavailable'];
    attempts: number;
    maxAttempts?: number;
    options: OptionRow[];
    pcs: PcChip[];
    /**
     * A result is for one PC: it counts against their limit and makes them the holder of what it grants (spec
     * section 8). Its buttons wait until a party member is picked.
     */
    needsPc: boolean;
    /**
     * Unavailable, or the picked PC has used up their attempts: the result buttons stay live but look subdued, so a
     * misclick is visible. Manual control is never blocked (spec section 2).
     */
    subdued: boolean;
    results: ActivityResultRow[];
    /** Its authored results, for the GM to read before pressing one, and what each degree button applies. */
    authored: ResultLine[];
    tips: Partial<Record<Degree, ResultLine>>;
    /** The automatic result, for its button's tooltip. */
    automaticTip?: ResultLine;
}

interface PreparationModel {
    /** The two cards of the run as a whole. */
    cards: { preparation: ShowControl; howItWorks: ShowControl };
    /** Preparation is over; the tab stays readable. */
    locked: boolean;
    days: number;
    limits: { perPc?: number; perParty?: number };
    attempts: number;
    attemptsLeft?: number;
    /** What the party may attempt over the days so far: its limit for a day, once per day. */
    partyLimit?: number;
    pcs: { id: string; name: string; attempts: number; attemptsLeft?: number }[];
    activities: ActivityRow[];
    extraDays: { id: string; gmText: string; playerText: string; taken: boolean }[];
}

function activityRow(input: GmViewInput, activity: Activity, name: NameOf): ActivityRow {
    const state = input.state.preparation.activities[activity.id];
    const picked = pickedMember(input.members, input.pickedPcs, activity.id);
    return {
        id: activity.id,
        name: activity.name,
        ...(activity.uuid && { uuid: activity.uuid }),
        secret: activity.options.some((option) => rollsSecret(option, activity)),
        hidden: activity.hidden,
        cost: activity.cost,
        requirementText: activity.requirements.text,
        available: state.available,
        ...(state.unavailable && { unavailable: state.unavailable }),
        attempts: state.attempts,
        ...(activity.maxAttempts !== undefined && { maxAttempts: activity.maxAttempts }),
        options: optionRows(activity.options, state.options),
        pcs: input.members.map(({ id, name: pcName }) => ({ id, name: pcName, picked: id === picked })),
        needsPc: picked === undefined,
        subdued: !state.available || (picked !== undefined && input.state.preparation.pcs[picked]?.attemptsLeft === 0),
        results: state.results.map(({ pc, degree, shown }) => ({
            ...(pc !== undefined && { pcName: name(pc) }),
            degree,
            shown,
            faked: degree !== shown,
        })),
        authored: authoredResults(activity, name),
        tips: resultTips(activity, name),
        ...withAutomaticTip(automaticTip(activity, name)),
    };
}

/** The Preparation tab: the activities, the limits, the extra days, and whether preparation is over. */
export function preparationModel(input: GmViewInput): PreparationModel {
    const { design, state, members } = input;
    const { preparation } = state;
    const name = nameLookup(input);
    return {
        cards: {
            preparation: showControl(input, { kind: 'preparation' }),
            howItWorks: showControl(input, { kind: 'howItWorks' }),
        },
        locked: preparation.locked,
        days: preparation.days,
        limits: design.preparation.limits,
        attempts: preparation.attempts,
        ...(preparation.attemptsLeft !== undefined && { attemptsLeft: preparation.attemptsLeft }),
        ...(preparation.partyLimit !== undefined && { partyLimit: preparation.partyLimit }),
        pcs: members.map(({ id, name: pcName }) => ({
            id,
            name: pcName,
            attempts: preparation.pcs[id]?.attempts ?? 0,
            ...(preparation.pcs[id]?.attemptsLeft !== undefined && { attemptsLeft: preparation.pcs[id].attemptsLeft }),
        })),
        activities: design.preparation.activities.map((activity) => activityRow(input, activity, name)),
        extraDays: design.preparation.extraDays.map(({ id, gmText, playerText }) => ({
            id,
            gmText,
            playerText,
            taken: preparation.extraDays[id]?.taken ?? false,
        })),
    };
}
