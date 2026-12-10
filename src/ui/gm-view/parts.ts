// What each part of the GM view renders with: the pure view models, plus what only Foundry can supply (words from
// the language file, pf2e's labels, enriched rich text). A new part is one entry here and one template.
import { localize } from '../../foundry/i18n';
import { degreeSchema } from '../../rules/schema/common';
import { apPoolSchema } from '../../rules/schema/effects';
import { warningMessage } from '../design-messages';
import { rollLabel } from '../roll-labels';
import { activeTimers, attentionModel, triggerChoices } from './models/attention';
import { designCheckModel } from './models/design-check';
import type { GmViewInput } from './models/input';
import { logModel, remindersModel } from './models/log';
import { flagsModel, objectivesModel } from './models/objectives';
import { opportunitiesModel } from './models/opportunities';
import type { Worded } from './models/details';
import type { OptionRow } from './models/options';
import { hasActedModel } from './models/party';
import { stripModel } from './models/strip';
import { word, wordAll } from './wording';

/** The four result buttons. Each degree has its own icon as well as its words, so that colour is never the only cue. */
const DEGREE_ICONS = {
    criticalSuccess: 'fa-solid fa-angles-up',
    success: 'fa-solid fa-angle-up',
    failure: 'fa-solid fa-angle-down',
    criticalFailure: 'fa-solid fa-angles-down',
} satisfies Record<(typeof degreeSchema.options)[number], string>;

const degrees = () =>
    degreeSchema.options.map((degree) => ({ degree, label: localize(`Degree.${degree}`), icon: DEGREE_ICONS[degree] }));

const withRolled = (options: OptionRow[]) => options.map((option) => ({ ...option, rolled: rollLabel(option.roll) }));

/** Rich text from the design, enriched as Foundry enriches journal text. The GM view is GM-only, so secrets show. */
const enrich = (html: string): Promise<string> =>
    html ? foundry.applications.ux.TextEditor.implementation.enrichHTML(html, { secrets: true }) : Promise.resolve('');

async function stripContext(input: GmViewInput): Promise<ApplicationRenderContext> {
    const strip = stripModel(input);
    const pools = apPoolSchema.options.map((pool) => ({
        pool,
        label: localize(`GmView.Pool.${pool}`),
        value: strip.ap[pool],
    }));
    return { strip, pools };
}

async function leftContext(input: GmViewInput): Promise<ApplicationRenderContext> {
    const objectives = await Promise.all(
        objectivesModel(input).map(async (objective) => ({
            ...objective,
            obstacles: await Promise.all(
                objective.obstacles.map(async (obstacle) => ({
                    ...obstacle,
                    options: withRolled(obstacle.options),
                    twistsHtml: await enrich(obstacle.twists),
                })),
            ),
        })),
    );
    const opportunities = opportunitiesModel(input).map((opportunity) => ({
        ...opportunity,
        options: withRolled(opportunity.options),
    }));
    return { objectives, flags: flagsModel(input), opportunities, degrees: degrees() };
}

/**
 * An event and what it changed, as two strings. A change worded exactly as its event (a manual mark, a dismissal)
 * says nothing new and is left out.
 */
function logLine(event: Worded, changes: Worded[]): { text: string; changesText: string } {
    const text = word('Event', event);
    const changesText = changes
        .map((change) => word('Change', change))
        .filter((line) => line !== text)
        .join('; ');
    return { text, changesText };
}

async function rightContext(input: GmViewInput): Promise<ApplicationRenderContext> {
    const attention = attentionModel(input).map((row) => {
        if (row.kind === 'complication') return { ...row, isComplication: true, options: withRolled(row.options) };
        if (row.kind === 'timer') return { ...row, isTimer: true, effectsText: wordAll('Effect', row.effects) };
        return { ...row, isOrphan: true, eventText: word('Event', row.event) };
    });
    const { entries, opening } = logModel(input);
    const designCheck = designCheckModel(input);
    return {
        attention,
        triggerChoices: triggerChoices(input),
        activeTimers: activeTimers(input),
        hasActed: hasActedModel(input),
        reminders: remindersModel(input),
        designCheck: { noParty: designCheck.noParty, warnings: designCheck.warnings.map(warningMessage) },
        log: entries.map((entry) => ({ ...entry, ...logLine(entry.event, entry.changes) })),
        openingText: wordAll('Change', opening),
        degrees: degrees(),
    };
}

export const PART_CONTEXTS = {
    strip: stripContext,
    left: leftContext,
    right: rightContext,
} satisfies Record<string, (input: GmViewInput) => Promise<ApplicationRenderContext>>;

export const isPart = (partId: string): partId is keyof typeof PART_CONTEXTS => partId in PART_CONTEXTS;
