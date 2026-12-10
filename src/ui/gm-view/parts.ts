// What each part of the GM view renders with: the pure view models, plus what only Foundry can supply (words from
// the language file, pf2e's labels, enriched rich text). A new part is one entry here and one template.
import { format, localize } from '../../foundry/i18n';
import { degreeSchema } from '../../rules/schema/common';
import { apPoolSchema } from '../../rules/schema/effects';
import { namedWarningMessages } from '../design-messages';
import { rollLabel, targetLabel } from '../roll-labels';
import { activeTimers, attentionModel, idleTimerChoices, triggerChoices } from './models/attention';
import { apMeterModel } from './models/ap-meter';
import { designCheckModel } from './models/design-check';
import type { GmViewInput } from './models/input';
import { logModel, remindersModel } from './models/log';
import { flagsModel, objectivesModel } from './models/objectives';
import { opportunitiesModel } from './models/opportunities';
import type { OptionRow } from './models/options';
import { edgePointsModel, libraryModel } from './models/edge-points';
import { improvisedModel } from './models/improvised';
import { jumpBarModel } from './models/jump-bar';
import { hasActedModel } from './models/party';
import { partyBarModel } from './models/party-bar';
import { preparationModel } from './models/preparation';
import { shownCardsModel } from './models/show';
import { type StripModel, stripModel } from './models/strip';
import { type ResultLine, plain } from './models/results';
import type { Degree } from '../../rules/schema/common';
import { logLine, word, wordAll } from './wording';

/** The four result buttons. Each degree has its own icon as well as its words, so that colour is never the only cue. */
const DEGREE_ICONS = {
    criticalSuccess: 'fa-solid fa-angles-up',
    success: 'fa-solid fa-angle-up',
    failure: 'fa-solid fa-angle-down',
    criticalFailure: 'fa-solid fa-angles-down',
} satisfies Record<(typeof degreeSchema.options)[number], string>;

const degrees = () =>
    degreeSchema.options.map((degree) => ({ degree, label: localize(`Degree.${degree}`), icon: DEGREE_ICONS[degree] }));

/** An element's authored results, worded for the expandable list under it. */
const authoredText = (lines: ResultLine[]) =>
    lines.map((line) => ({
        ...line,
        label: line.degree ? localize(`Degree.${line.degree}`) : localize('GmView.Results.Automatic'),
        effectsText: wordAll('Effect', line.effects),
    }));

/** One result as a tooltip: what the list says of it, on one line. */
function tipText({ gmText, playerText, effects }: ResultLine): string {
    const effectsText = wordAll('Effect', effects);
    return [
        plain(gmText),
        playerText && `${localize('GmView.Results.Players')} ${plain(playerText)}`,
        effectsText && `${localize('GmView.Results.Effects')} ${effectsText}`,
    ]
        .filter(Boolean)
        .join(' ');
}

/** An element row's result lists and tooltips, worded: the list, each degree button's tip, the automatic one's. */
const withResultWords = <
    Row extends { authored: ResultLine[]; tips: Partial<Record<Degree, ResultLine>>; automaticTip?: ResultLine },
>(
    row: Row,
) => ({
    authored: authoredText(row.authored),
    tips: Object.fromEntries(Object.entries(row.tips).map(([degree, line]) => [degree, tipText(line)])),
    ...(row.automaticTip && { automaticTip: tipText(row.automaticTip) }),
});

const withRolled = (options: OptionRow[]) =>
    options.map((option) => ({ ...option, rolled: rollLabel(option.roll), dcLabel: targetLabel(option.roll) }));

/** Rich text from the design, enriched as Foundry enriches journal text. The GM view is GM-only, so secrets show. */
const enrich = (html: string): Promise<string> =>
    html ? foundry.applications.ux.TextEditor.implementation.enrichHTML(html, { secrets: true }) : Promise.resolve('');

/** Each AP pool with its words and count, for the minus and plus buttons. */
const apPools = ({ ap }: StripModel) =>
    apPoolSchema.options.map((pool) => ({ pool, label: localize(`GmView.Pool.${pool}`), value: ap[pool] }));

async function stripContext(input: GmViewInput): Promise<ApplicationRenderContext> {
    const strip = stripModel(input);
    return { strip, pools: apPools(strip), shownCards: shownCardsModel(input) };
}

async function commandContext(input: GmViewInput): Promise<ApplicationRenderContext> {
    const strip = stripModel(input);
    return { strip, pools: apPools(strip), meter: apMeterModel(strip), party: partyBarModel(input) };
}

async function leftContext(input: GmViewInput): Promise<ApplicationRenderContext> {
    const objectives = await Promise.all(
        objectivesModel(input).map(async (objective) => ({
            ...objective,
            obstacles: await Promise.all(
                objective.obstacles.map(async (obstacle) => ({
                    ...obstacle,
                    options: withRolled(obstacle.options),
                    ...withResultWords(obstacle),
                    pending: obstacle.pending.map((owed) => ({
                        ...owed,
                        effectsText: wordAll('Effect', owed.effects),
                    })),
                    twistsHtml: await enrich(obstacle.twists),
                })),
            ),
        })),
    );
    const opportunities = opportunitiesModel(input).map((opportunity) => ({
        ...opportunity,
        options: withRolled(opportunity.options),
        ...withResultWords(opportunity),
    }));
    return { objectives, flags: flagsModel(input), opportunities, degrees: degrees() };
}

/** What one degree of an improvised check does, signed ("+1 IP, +2 AP"), leaving out a zero part. IP counts only toward an objective. */
function improvisedEffectText({ ip, ap }: { ip: number; ap: number }, countsIp: boolean): string {
    const parts = [
        countsIp && ip > 0 && format('GmView.Improvised.EffectIp', { amount: ip }),
        ap > 0 && format('GmView.Improvised.EffectAp', { amount: ap }),
    ].filter(Boolean);
    return parts.length ? parts.join(', ') : localize('GmView.Improvised.NoEffect');
}

/** Each improvised check with what every degree does, to show on its result button. */
const improvisedRows = (input: GmViewInput) =>
    improvisedModel(input).map((row) => ({
        ...row,
        details: Object.fromEntries(
            degreeSchema.options.map((degree) => [
                degree,
                improvisedEffectText(row.effects[degree], row.objectiveName !== undefined),
            ]),
        ),
    }));

async function rightContext(input: GmViewInput): Promise<ApplicationRenderContext> {
    const attention = attentionModel(input).map((row) => {
        if (row.kind === 'complication')
            return {
                ...row,
                isComplication: true,
                options: withRolled(row.options),
                ...withResultWords(row),
            };
        if (row.kind === 'timer') return { ...row, isTimer: true, effectsText: wordAll('Effect', row.effects) };
        return { ...row, isOrphan: true, eventText: word('Event', row.event) };
    });
    const { entries, opening } = logModel(input);
    const designCheck = designCheckModel(input);
    const timers = activeTimers(input);
    const edgePoints = edgePointsModel(input);
    const improvised = improvisedRows(input);
    return {
        attention,
        triggerChoices: triggerChoices(input),
        timerChoices: idleTimerChoices(input),
        activeTimers: timers,
        hasActed: hasActedModel(input),
        reminders: remindersModel(input),
        designCheck: {
            noParty: designCheck.noParty,
            warnings: namedWarningMessages(input.design, designCheck.warnings),
        },
        log: entries.map((entry) => ({ ...entry, ...logLine(entry.event, entry.changes) })),
        openingText: wordAll('Change', opening),
        edgePoints,
        library: libraryModel(input),
        improvised,
        jumpBar: jumpBarModel({
            attention: attention.length,
            timers: timers.length,
            edgePoints: edgePoints.length,
            improvised: improvised.length,
        }),
        degrees: degrees(),
    };
}

/** The compendium entry of an activity, as a link Foundry draws (`@UUID`), or nothing when the design gives none. */
const compendiumLink = (uuid: string | undefined, name: string): Promise<string> =>
    uuid ? enrich(`@UUID[${uuid}]{${name}}`) : Promise.resolve('');

async function preparationContext(input: GmViewInput): Promise<ApplicationRenderContext> {
    const preparation = preparationModel(input);
    const activities = await Promise.all(
        preparation.activities.map(async (activity) => ({
            ...activity,
            link: await compendiumLink(activity.uuid, activity.name),
            options: withRolled(activity.options),
            ...withResultWords(activity),
        })),
    );
    return { preparation: { ...preparation, activities }, degrees: degrees(), shownCards: shownCardsModel(input) };
}

export const PART_CONTEXTS = {
    strip: stripContext,
    command: commandContext,
    left: leftContext,
    right: rightContext,
    preparation: preparationContext,
    // The estimate tab holds only the feasibility panel, which the view mounts after rendering (`gm-view.ts`).
    estimate: async () => ({}),
} satisfies Record<string, (input: GmViewInput) => Promise<ApplicationRenderContext>>;

export const isPart = (partId: string): partId is keyof typeof PART_CONTEXTS => partId in PART_CONTEXTS;
