// What each part of the GM view renders with: the pure view models, plus what only Foundry can supply (words from
// the language file, pf2e's labels, enriched rich text). A new part is one entry here and one template.
import { format, localize } from '../../foundry/i18n';
import { GM_VIEW_LAYOUTS } from '../../foundry/settings';
import { degreeSchema } from '../../rules/schema/common';
import { apPoolSchema } from '../../rules/schema/effects';
import { namedWarningMessages } from '../design-messages';
import { rollLabel, targetLabel } from '../roll-labels';
import {
    type AttentionRow,
    type ComplicationAttention,
    activeTimers,
    attentionModel,
    complicationModel,
    idleTimerChoices,
    triggerChoices,
} from './models/attention';
import { apMeterModel } from './models/ap-meter';
import { designCheckModel } from './models/design-check';
import {
    type FocusGroup,
    type FocusKind,
    type FocusRow,
    complicationStatus,
    focusGroups,
    focusKeyText,
    focusRow,
    initialFocus,
    isWaiting,
    resolveFocus,
} from './models/focus';
import type { GmViewInput } from './models/input';
import { logModel, remindersModel } from './models/log';
import { type ObjectiveRow, type ObstacleRow, flagsModel, objectivesModel } from './models/objectives';
import { type OpportunityRow, opportunitiesModel } from './models/opportunities';
import type { OptionRow } from './models/options';
import { edgePointsModel, libraryModel } from './models/edge-points';
import { improvisedModel } from './models/improvised';
import { jumpBarModel } from './models/jump-bar';
import { type PartyStatus, hasActedModel } from './models/party';
import { partyBarModel } from './models/party-bar';
import { preparationModel } from './models/preparation';
import { shownCardsModel } from './models/show';
import { type StripModel, stripModel } from './models/strip';
import { type DegreeEffect, type ResultLine, plain } from './models/results';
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

/** What a degree does, in short, for its button ("+1 IP, effects"); empty when it brings nothing. */
function degreeEffectText({ ip, ap, authored }: DegreeEffect): string {
    return [
        ip > 0 && format('GmView.DegreeEffect.ip', { amount: ip }),
        ap > 0 && format('GmView.DegreeEffect.ap', { amount: ap }),
        authored && localize('GmView.DegreeEffect.authored'),
    ]
        .filter(Boolean)
        .join(', ');
}

/** What each degree button says it does, by degree, for `degrees.hbs`'s `details`. */
const degreeDetails = (effects: Record<Degree, DegreeEffect>): Record<string, string> =>
    Object.fromEntries(Object.entries(effects).map(([degree, effect]) => [degree, degreeEffectText(effect)]));

/**
 * An element row's result lists and buttons, worded: the list, each degree button's tip and what it says it does, and
 * the automatic one's tip.
 */
const withResultWords = <
    Row extends {
        authored: ResultLine[];
        tips: Partial<Record<Degree, ResultLine>>;
        degreeEffects?: Record<Degree, DegreeEffect>;
        automaticTip?: ResultLine;
    },
>(
    row: Row,
) => ({
    authored: authoredText(row.authored),
    tips: Object.fromEntries(Object.entries(row.tips).map(([degree, line]) => [degree, tipText(line)])),
    ...(row.degreeEffects && { details: degreeDetails(row.degreeEffects) }),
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

/** A count in words, from the singular and plural lines under `key`. */
const counted = (key: string, count: number): string => format(`${key}.${count === 1 ? 'one' : 'other'}`, { count });

/** A party chip's status in words. A held PC is worded as an obstacle's PC chip words it. */
const partyStatusText = ({ status, blockedBy }: { status: PartyStatus; blockedBy?: string }): string =>
    status === 'held'
        ? format('GmView.BlockedBy', { complications: blockedBy ?? '' })
        : localize(`GmView.Party.Status.${status}`);

/** The party bar in words: each chip's status, and how many cards players see. */
function partyContext(input: GmViewInput) {
    const party = partyBarModel(input);
    return {
        ...party,
        members: party.members.map((member) => ({ ...member, statusText: partyStatusText(member) })),
        shownText: counted('GmView.Party.Cards', party.shownCount),
    };
}

async function commandContext(input: GmViewInput): Promise<ApplicationRenderContext> {
    const strip = stripModel(input);
    return { strip, pools: apPools(strip), meter: apMeterModel(strip), party: partyContext(input) };
}

/** An obstacle as its partial draws it: options rolled, results and owed effects worded, twists enriched. */
async function obstacleContext(obstacle: ObstacleRow) {
    return {
        ...obstacle,
        options: withRolled(obstacle.options),
        ...withResultWords(obstacle),
        pending: obstacle.pending.map((owed) => ({ ...owed, effectsText: wordAll('Effect', owed.effects) })),
        twistsHtml: await enrich(obstacle.twists),
    };
}

const objectiveContext = async (objective: ObjectiveRow) => ({
    ...objective,
    obstacles: await Promise.all(objective.obstacles.map(obstacleContext)),
});

const opportunityContext = (opportunity: OpportunityRow) => ({
    ...opportunity,
    options: withRolled(opportunity.options),
    ...withResultWords(opportunity),
});

async function leftContext(input: GmViewInput): Promise<ApplicationRenderContext> {
    const objectives = await Promise.all(objectivesModel(input).map(objectiveContext));
    const opportunities = opportunitiesModel(input).map(opportunityContext);
    return { objectives, flags: flagsModel(input), opportunities, degrees: degrees() };
}

/** An improvised check's tally in words ("2 successes, 1 failure"), in Full view and in the list. */
const tallyText = ({ successes, failures }: { successes: number; failures: number }): string =>
    format('GmView.Improvised.Tally', {
        successes: counted('GmView.Improvised.Successes', successes),
        failures: counted('GmView.Improvised.Failures', failures),
    });

/** Each improvised check with its tally and what every degree does, to show on its result button. */
const improvisedRows = (input: GmViewInput) =>
    improvisedModel(input).map((row) => ({
        ...row,
        tallyText: tallyText(row.tally),
        details: degreeDetails(row.degreeEffects),
    }));

/** A complication as the attention partial and the complication pane draw it. */
const complicationContext = (row: ComplicationAttention) => ({
    ...row,
    isComplication: true,
    options: withRolled(row.options),
    ...withResultWords(row),
});

/** A Needs you entry as the attention partial draws it. */
function attentionContext(row: AttentionRow) {
    if (row.kind === 'complication') return complicationContext(row);
    if (row.kind === 'timer') return { ...row, isTimer: true, effectsText: wordAll('Effect', row.effects) };
    return { ...row, isOrphan: true, eventText: word('Event', row.event) };
}

/** The log, newest first, and what already held when the run opened. */
function logContext(input: GmViewInput) {
    const { entries, opening } = logModel(input);
    return {
        log: entries.map((entry) => ({ ...entry, ...logLine(entry.event, entry.changes) })),
        openingText: wordAll('Change', opening),
    };
}

function designCheckContext(input: GmViewInput) {
    const designCheck = designCheckModel(input);
    return { noParty: designCheck.noParty, warnings: namedWarningMessages(input.design, designCheck.warnings) };
}

/** The timers the GM can start by hand, and those counting down. */
const timersContext = (input: GmViewInput) => ({
    timerChoices: idleTimerChoices(input),
    activeTimers: activeTimers(input),
});

async function rightContext(input: GmViewInput): Promise<ApplicationRenderContext> {
    const attention = attentionModel(input).map(attentionContext);
    const timers = timersContext(input);
    const edgePoints = edgePointsModel(input);
    const improvised = improvisedRows(input);
    return {
        attention,
        triggerChoices: triggerChoices(input),
        ...timers,
        hasActed: hasActedModel(input),
        reminders: remindersModel(input),
        designCheck: designCheckContext(input),
        ...logContext(input),
        edgePoints,
        library: libraryModel(input),
        improvised,
        jumpBar: jumpBarModel({
            attention: attention.length,
            timers: timers.activeTimers.length,
            edgePoints: edgePoints.length,
            improvised: improvised.length,
        }),
        degrees: degrees(),
    };
}

async function layoutContext({ layout }: GmViewInput): Promise<ApplicationRenderContext> {
    return {
        layouts: GM_VIEW_LAYOUTS.map((id) => ({
            id,
            label: localize(`GmView.Layout.${id}`),
            current: id === layout,
        })),
    };
}

const kindWord = (kind: FocusKind): string => localize(`GmView.Focus.Kind.${kind}`);
/** Statuses the rest of the GM view already words keep that one line; the list's own are under `Focus.Status`. */
const SHARED_STATUS_KEYS: Record<string, string> = {
    fired: 'GmView.Fired',
    available: 'GmView.Available',
    complete: 'GmView.Complete',
    skipped: 'GmView.Skipped',
};

const statusWord = (status: string): string => localize(SHARED_STATUS_KEYS[status] ?? `GmView.Focus.Status.${status}`);
const numberIn = (row: FocusRow, key: string): number => Number(row.detail[key] ?? 0);

/** How far an objective is, in its own unit, after its state when that is not open. */
function objectiveState(row: FocusRow, input: GmViewInput): string {
    const completion = input.design.objectives.find(({ id }) => id === row.id)?.completion.kind;
    const progress = format('GmView.Focus.Progress', {
        progress: numberIn(row, 'progress'),
        target: numberIn(row, 'target'),
        unit: completion ? localize(`GmView.Unit.${completion}`) : '',
    });
    return row.status === 'open' ? progress : `${statusWord(row.status)}, ${progress}`;
}

function obstacleState(row: FocusRow): string {
    const status = localize(`GmView.Status.${row.status}`);
    if (row.detail.ip === undefined) return status;
    const ip = format('GmView.Focus.Ip', { ip: numberIn(row, 'ip'), need: numberIn(row, 'need') });
    return `${status}, ${ip}`;
}

/** Each kind of list row in words: its name, and its state. The run's own rows are named by their kind. */
const ROW_WORDS: Record<FocusKind, (row: FocusRow, input: GmViewInput) => { name: string; state: string }> = {
    complication: (row) => ({ name: row.name, state: statusWord(row.status) }),
    timer: (row) => ({ name: row.name, state: statusWord(row.status) }),
    orphan: (row) => ({ name: kindWord('orphan'), state: format('GmView.Missing', { id: row.name }) }),
    objective: (row, input) => ({ name: row.name, state: objectiveState(row, input) }),
    obstacle: (row) => ({ name: row.name, state: obstacleState(row) }),
    opportunity: (row) => ({ name: row.name, state: statusWord(row.status) }),
    improvised: (row) => ({
        name: row.name,
        state: tallyText({ successes: numberIn(row, 'successes'), failures: numberIn(row, 'failures') }),
    }),
    awareness: (_row, input) => ({
        name: kindWord('awareness'),
        state: stripModel(input).band?.name ?? localize('GmView.NoBand'),
    }),
    edgePoints: (row) => ({
        name: kindWord('edgePoints'),
        state: format('GmView.Focus.Held', { count: numberIn(row, 'held') }),
    }),
    timers: (row) => ({
        name: kindWord('timers'),
        state: format('GmView.Focus.Running', { count: numberIn(row, 'running') }),
    }),
    flags: (row) => ({ name: kindWord('flags'), state: counted('GmView.Focus.Flags', numberIn(row, 'count')) }),
    shown: (row) => ({ name: kindWord('shown'), state: counted('GmView.Party.Cards', numberIn(row, 'count')) }),
    designCheck: (row) => ({
        name: kindWord('designCheck'),
        state: counted('GmView.Focus.Warnings', numberIn(row, 'warnings')),
    }),
    log: (row) => {
        const reminders = numberIn(row, 'reminders');
        return { name: kindWord('log'), state: reminders ? counted('GmView.Focus.Reminders', reminders) : '' };
    },
};

const rowWords = (row: FocusRow, input: GmViewInput) => ({
    ...row,
    ...ROW_WORDS[row.kind](row, input),
    dimmed: row.detail.hidden === 1,
});

/** A list group in words: an objective's group is headed by the objective, the others by the group's name. */
function groupWords(group: FocusGroup, input: GmViewInput) {
    const heading = group.heading && rowWords(group.heading, input);
    return {
        ...group,
        heading,
        title: heading ? heading.name : localize(`GmView.Focus.Group.${group.id}`),
        rows: group.rows.map((row) => rowWords(row, input)),
    };
}

async function listContext(input: GmViewInput): Promise<ApplicationRenderContext> {
    // A focus the run lost marks no row; before the first focus the rules' pick is marked.
    const marked = input.focused ?? resolveFocus(input, undefined).key;
    const groups = focusGroups(input, marked, input.collapsedToggles);
    return {
        groups: groups.map((group) => groupWords(group, input)),
        nothingWaits: attentionModel(input).length === 0,
    };
}

type FocusPane = (input: GmViewInput, id: string) => Promise<ApplicationRenderContext | undefined>;

/** A Needs you entry's pane: the same entry Full view lists under "Needs attention". */
const needsPane =
    (kind: 'timer' | 'orphan'): FocusPane =>
    async (input, id) => {
        const entry = attentionModel(input).find((row) => row.kind === kind && row.id === id);
        return entry && { attention: attentionContext(entry) };
    };

/**
 * What each kind of focus pane draws, through the builders and partials Full view uses (focus mode spec section
 * 5.5). Undefined when the run has no such item.
 */
const FOCUS_PANES: Record<FocusKind, FocusPane> = {
    // An obstacle's pane also says which objective it belongs to, as the list's grouping does.
    obstacle: async (input, id) => {
        const objective = objectivesModel(input).find(({ obstacles }) => obstacles.some((row) => row.id === id));
        const obstacle = objective?.obstacles.find((row) => row.id === id);
        return obstacle && { obstacle: await obstacleContext(obstacle), where: objective?.name };
    },
    // Each of its obstacles is an item of its own in the list, so the pane draws the objective without them.
    objective: async (input, id) => {
        const objective = objectivesModel(input).find((row) => row.id === id);
        return objective && { objective: { ...objective, obstacles: [] } };
    },
    opportunity: async (input, id) => {
        const opportunity = opportunitiesModel(input).find((row) => row.id === id);
        return opportunity && { opportunity: opportunityContext(opportunity) };
    },
    // A waiting complication is worked on as its Needs you entry; any other can be triggered by hand.
    complication: async (input, id) => {
        const complication = complicationModel(input, id);
        if (!complication) return undefined;
        if (isWaiting(input, { kind: 'complication', id })) return { attention: complicationContext(complication) };
        const status = statusWord(complicationStatus(input.state.complications[id]));
        return { complication: { ...complicationContext(complication), status } };
    },
    timer: needsPane('timer'),
    orphan: needsPane('orphan'),
    improvised: async (input, id) => {
        const improvised = improvisedRows(input).filter((row) => row.id === id);
        return improvised.length > 0 ? { improvised } : undefined;
    },
    awareness: async (input) => ({ strip: stripModel(input) }),
    edgePoints: async (input) => ({ edgePoints: edgePointsModel(input), library: libraryModel(input) }),
    timers: async (input) => {
        const timers = timersContext(input);
        const none = timers.timerChoices.length === 0 && timers.activeTimers.length === 0;
        return { ...timers, ...(none && { quiet: localize('GmView.Focus.NoTimers') }) };
    },
    flags: async (input) => ({ flags: flagsModel(input) }),
    shown: async (input) => ({ shownCards: shownCardsModel(input) }),
    designCheck: async (input) => ({ designCheck: designCheckContext(input) }),
    log: async (input) => ({ reminders: remindersModel(input), ...logContext(input) }),
};

/** The pane's notice when the run lost the focused item, offering the item the rules pick instead (spec 5.6). */
function lostContext(input: GmViewInput): ApplicationRenderContext {
    const instead = initialFocus(input);
    const row = focusRow(input, instead);
    return {
        lost: true,
        instead: { key: focusKeyText(instead), name: row ? rowWords(row, input).name : kindWord(instead.kind) },
    };
}

async function focusContext(input: GmViewInput): Promise<ApplicationRenderContext> {
    const { key, lost } = resolveFocus(input, input.focused);
    const pane = lost ? undefined : await FOCUS_PANES[key.kind](input, key.id ?? '');
    if (!pane) return lostContext(input);
    const kind = kindWord(key.kind);
    const kindLabel =
        typeof pane.where === 'string' ? format('GmView.Focus.KindIn', { kind, where: pane.where }) : kind;
    return { kind: key.kind, kindLabel, degrees: degrees(), ...pane };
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
    layout: layoutContext,
    list: listContext,
    focus: focusContext,
    left: leftContext,
    right: rightContext,
    preparation: preparationContext,
    // The estimate tab holds only the feasibility panel, which the view mounts after rendering (`gm-view.ts`).
    estimate: async () => ({}),
} satisfies Record<string, (input: GmViewInput) => Promise<ApplicationRenderContext>>;

export const isPart = (partId: string): partId is keyof typeof PART_CONTEXTS => partId in PART_CONTEXTS;
