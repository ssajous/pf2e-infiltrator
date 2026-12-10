// A design in which every free-text field carries a marker that names the field, and a run of it that reaches every
// kind of player surface. The secrecy tests read what comes out of each surface and hold it to the table in
// `players-may-see.ts`. A second copy of the design also has a number found nowhere else in every DC, every hidden
// Awareness Point amount and every IP need.
import { readFileSync } from 'node:fs';
import * as events from '../../../src/rules/events';
import { describeDesignFields } from '../../../src/rules/fields';
import { visitFields } from '../../../src/rules/fields/walk';
import { withGrantSnapshot } from '../../../src/rules/grants';
import { migrateDesign } from '../../../src/rules/migrations';
import type { Party } from '../../../src/rules/party';
import { reduce } from '../../../src/rules/reducer';
import type { HeldEdgePoint, LogEntry, RunState } from '../../../src/rules/reducer/state';
import type { Degree } from '../../../src/rules/schema/common';
import { type Design, parseDesign } from '../../../src/rules/schema/design';
import type { EventStamp, LogEvent } from '../../../src/rules/schema/events';
import type { Log } from '../../../src/rules/schema/run';

type Plain = Record<string, unknown>;
type Step = (stamp: EventStamp, before: RunState) => LogEvent;

const journal = JSON.parse(
    readFileSync(new URL('../../../examples/example-infiltration.json', import.meta.url), 'utf8'),
);

function parsed(raw: unknown): Design {
    const result = parseDesign(raw);
    if (!result.ok) throw new Error(`the marked design does not parse: ${JSON.stringify(result.errors)}`);
    return result.design;
}

/** A path with every list position left out, so that it names a field of the design and not one value of it. */
export const fieldOf = (path: PropertyKey[]): string =>
    path
        .reduce<string>((field, step) => (typeof step === 'number' ? `${field}[]` : `${field}.${String(step)}`), '')
        .slice(1);

const at = (root: unknown, path: PropertyKey[]): Plain =>
    path.reduce<Plain>((node, step) => node[step as string] as Plain, root as Plain);

// What the example lacks and a secrecy test needs: something hidden from the start, an option that is closed, an
// obstacle that is locked, a result of its own at every degree, and a Lore and a pf2e action among every element's
// ways through.
const HIDDEN_OBJECTIVE = ['objectives', 1];
const HIDDEN_ACTIVITY = ['preparation', 'activities', 3];
const CLOSED_OPTION = ['obstacles', 0, 'options', 0];
const LOCKED_OBSTACLE = ['obstacles', 1];
const TOLD_AT_EVERY_DEGREE = ['preparation', 'activities', 5];
const TIMER_WITHOUT_PLAYER_TEXT = ['timers', 1];
const HOLDS_ALWAYS = { kind: 'all', conditions: [] };
const HOLDS_NEVER = { kind: 'any', conditions: [] };

/** A library id is the GM's word for an Edge Point, and could give a poisoned one away: it carries this mark. */
export const LIBRARY_ID_MARK = 'zzlibrary-';

function withALoreAndAnAction(options: Plain[]): void {
    if (options[0]) options[0].roll = { kind: 'lore', name: 'a Lore' };
    if (options[1]) options[1].roll = { kind: 'action', action: 'an-action', variant: 'a-variant' };
}

function withEveryKindOfSecret(example: Design): Design {
    const draft: unknown = structuredClone(example);
    at(draft, HIDDEN_OBJECTIVE).hidden = true;
    at(draft, HIDDEN_ACTIVITY).hidden = true;
    at(draft, CLOSED_OPTION).closedWhen = HOLDS_ALWAYS;
    at(draft, [...LOCKED_OBSTACLE, 'requirements']).condition = HOLDS_NEVER;
    at(draft, [...TOLD_AT_EVERY_DEGREE, 'results']).criticalSuccess = { gmText: 'text', playerText: 'text' };
    for (const list of [['obstacles'], ['complications'], ['opportunities'], ['preparation', 'activities']]) {
        const elements = at(draft, list) as unknown as { options: Plain[] }[];
        elements.forEach(({ options }) => withALoreAndAnAction(options));
    }
    const library = at(draft, ['edgeLibrary']) as unknown as { id: string }[];
    library.forEach((entry) => (entry.id = `${LIBRARY_ID_MARK}${entry.id}`));
    return parsed(JSON.parse(JSON.stringify(draft).replaceAll('"edgePoint":"', `"edgePoint":"${LIBRARY_ID_MARK}`)));
}

/** A trait with this value changes how a roll is made, so it stays what it is. */
const TRAITS_THAT_ACT = ['secret'];

// Lower case and free of spaces, so that a marker passes for the slug of an action or of a Lore in a roll link.
// A copy of a marked text that must be told from the others carries letters after its marker.
const MARK = /mk(\d{4})km[a-z0-9]*/g;
const marker = (index: number): string => `mk${String(index).padStart(4, '0')}km`;

/**
 * Marks every free-text field, found by the description of the design's fields: a text that is no id, no pointer
 * and no choice. A text field added to the schema later is marked here without anyone thinking of this file, as long
 * as the design holds a value for it, which `players-may-see.test.ts` checks.
 */
function mark(design: Design): { design: Design; paths: PropertyKey[][] } {
    const draft = structuredClone(design);
    const paths: PropertyKey[][] = [];
    visitFields(describeDesignFields(), design, ({ shape, value, path }) => {
        if (shape.control !== 'text' || TRAITS_THAT_ACT.includes(value as string)) return;
        at(draft, path.slice(0, -1))[path.at(-1) as string] = marker(paths.length);
        paths.push(path);
    });
    at(draft, TIMER_WITHOUT_PLAYER_TEXT).playerText = '';
    return { design: draft, paths };
}

const marked = mark(withEveryKindOfSecret(parsed(migrateDesign(journal.pages[0].system))));

/** Every marked text that something carries, each one whole. */
export const markersIn = (text: string): string[] => text.match(MARK) ?? [];

/** Every marked field whose text something carries. */
export const fieldsIn = (text: string): string[] =>
    [...text.matchAll(MARK)].map((match) => fieldOf(marked.paths[Number(match[1])]));

export const markedFields = (): string[] => [...new Set(marked.paths.map(fieldOf))];

/** Numbers found nowhere else in a run, by what they are: each one planted is a little above its base. */
export const TELLTALE = { dc: 90000, hiddenAp: 70000, ip: 30000 } as const;
export type Telltale = keyof typeof TELLTALE;
const TELLTALE_SPAN = 9999;

/** Plants a telltale number in every DC, every hidden Awareness Point amount and every IP need. */
function plantNumbers(value: unknown, key: string, planted: Record<Telltale, number>): unknown {
    const next = (kind: Telltale): number => TELLTALE[kind] + ++planted[kind];
    if (Array.isArray(value)) return value.map((item) => plantNumbers(item, key, planted));
    if (key === 'ip' && value !== undefined) return next('ip');
    if (typeof value !== 'object' || value === null) return value;
    const node = value as Plain;
    if (key === 'dc') return { kind: 'fixed', value: next('dc') };
    const inside = Object.fromEntries(
        Object.entries(node).map(([name, child]) => [name, plantNumbers(child, name, planted)]),
    );
    if (key === 'hiddenAp') return { ...inside, amount: next('hiddenAp') };
    if (node.kind === 'ap' && node.pool === 'hidden') return { ...inside, amount: next('hiddenAp') };
    if (node.kind === 'ipTarget') return { ...inside, target: next('ip') };
    return inside;
}

/** How many numbers of each kind the telltale design holds. */
export const PLANTED: Record<Telltale, number> = { dc: 0, hiddenAp: 0, ip: 0 };

/** Every kind of telltale number that something carries. */
export function numbersIn(text: string): Telltale[] {
    const numbers = (text.match(/\d+/g) ?? []).map(Number);
    return (Object.keys(TELLTALE) as Telltale[]).filter((kind) =>
        numbers.some((number) => number > TELLTALE[kind] && number <= TELLTALE[kind] + TELLTALE_SPAN),
    );
}

export const party: Party = { level: 5, members: [1, 2, 3, 4].map((n) => ({ id: `pc${n}`, name: `PC ${n}` })) };

/** Who looks: the PC who holds every Edge Point and is told the truth of some, another PC, and nobody's PC. */
export const VIEWERS: Record<'holder' | 'other' | 'nobody', { pcs: string[] }> = {
    holder: { pcs: ['pc1'] },
    other: { pcs: ['pc2'] },
    nobody: { pcs: [] },
};
export type ViewerName = keyof typeof VIEWERS;
export const VIEWER_NAMES = Object.keys(VIEWERS) as ViewerName[];
export const HOLDER = VIEWERS.holder.pcs[0];

export const isToldTo = ({ revealedTo = [] }: HeldEdgePoint, viewer: ViewerName): boolean =>
    revealedTo === 'everyone' || revealedTo.some((pc) => VIEWERS[viewer].pcs.includes(pc));

/**
 * The texts a viewer must not be shown at one moment of a run, whatever the table allows their fields: those of an
 * objective or an activity that is hidden and of an option that is closed, the player text of a result that is
 * faked as another, and the truth of each Edge Point nobody has revealed to them.
 */
export function withheldFrom(design: Design, state: RunState, viewer: ViewerName): string[] {
    const hiddenObjectives = design.objectives.filter(({ id }) => state.objectives[id].hidden);
    const hiddenActivities = design.preparation.activities.filter(({ hidden }) => hidden);
    const closedOptions = design.obstacles.flatMap(({ id, options }) =>
        options.filter((option) => state.obstacles[id].options[option.id].closed),
    );
    const fakedResults = design.preparation.activities
        .flatMap(({ results }) => Object.values(results))
        .filter((result) => result.fakeAs !== undefined);
    const untold = state.edgePoints.filter((held) => !isToldTo(held, viewer));
    return [
        ...markersIn(JSON.stringify([hiddenObjectives, hiddenActivities, closedOptions])),
        ...fakedResults.map(({ playerText }) => playerText),
        ...untold.map(({ edgePoint }) => edgePoint.gmTruth),
    ];
}

const preparation =
    (activity: string, degree: Degree, pc: string): Step =>
    (stamp) =>
        events.preparationResultEvent(stamp, { activity, degree, pc });

/** What becomes of the copies the GM grants of each library Edge Point. Each ends its truth with the word. */
const COPIES = ['held', 'spent', 'toldtoitsholder', 'toldtoeveryone'] as const;
const copyOf = (state: RunState, library: string, copy: (typeof COPIES)[number]): string =>
    state.edgePoints.filter((held) => held.libraryId === library && held.edgePoint.gmTruth.endsWith(copy))[0].id;
/** An Edge Point that a preparation result wrote out in place, still unspent and its truth untold. */
const writtenInPlace = (state: RunState): string =>
    state.edgePoints.filter((held) => !held.libraryId && !held.spent && !held.revealedTo)[0].id;

const FAR_PAST_FAILURE = 30;

/** The steps of a run that produces every kind of card and of chat card, in an order a table could have. */
function stepsOf(design: Design): Step[] {
    const hiddenActivity = (at(design, HIDDEN_ACTIVITY) as { id: string }).id;
    // Each copy has a truth of its own, so that one told to a player can be told from one that is not.
    const granted = design.edgeLibrary.flatMap(({ id, ...edgePoint }) =>
        COPIES.map((copy): Step => (stamp) => {
            const itsOwn = { ...edgePoint, gmTruth: `${edgePoint.gmTruth}${copy}` };
            return events.edgePointGrantEvent(stamp, itsOwn, id, HOLDER);
        }),
    );
    const usedAndRevealed = design.edgeLibrary.flatMap(({ id }): Step[] => [
        (stamp, before) => events.edgePointSpendEvent(stamp, copyOf(before, id, 'spent')),
        (stamp, before) => events.edgePointRevealEvent(stamp, copyOf(before, id, 'toldtoitsholder'), 'holder'),
        (stamp, before) => events.edgePointRevealEvent(stamp, copyOf(before, id, 'toldtoeveryone'), 'everyone'),
    ]);
    return [
        preparation('gain-contact', 'success', 'pc1'),
        preparation('gain-contact', 'criticalFailure', 'pc2'),
        preparation('bribe-contact', 'criticalFailure', 'pc3'),
        preparation('forge-documents', 'failure', 'pc4'),
        (stamp) => events.extraDayEvent(stamp, 'second-day'),
        preparation(hiddenActivity, 'criticalFailure', 'pc1'),
        preparation('secure-disguises', 'criticalSuccess', 'pc2'),
        preparation('secure-disguises', 'failure', 'pc3'),
        preparation('scout-location', 'criticalFailure', 'pc4'),
        (stamp) => events.startEvent(stamp, 'house-on-edge'),
        ...granted,
        ...usedAndRevealed,
        (stamp, before) => events.edgePointSpendEvent(stamp, writtenInPlace(before)),
        (stamp, before) => events.edgePointRevealEvent(stamp, writtenInPlace(before), 'everyone'),
        (stamp) => events.objectiveHiddenEvent(stamp, 'get-inside', true),
        (stamp) => events.objectiveHiddenEvent(stamp, 'get-inside', false),
        ...design.timers.map(
            ({ id }): Step =>
                (stamp) =>
                    events.timerStartEvent(stamp, id),
        ),
        (stamp) => events.resultEvent(stamp, { target: 'coal-chute', degree: 'success', pc: 'pc1' }),
        (stamp) => events.resultEvent(stamp, { target: 'coal-chute', degree: 'criticalFailure', pc: 'pc2' }),
        (stamp) =>
            events.resultEvent(stamp, { target: 'night-clerks', degree: 'criticalSuccess', option: 'small-talk' }),
        (stamp) => events.flagChangeEvent(stamp, 'password-known', true),
        (stamp) => events.endRoundEvent(stamp),
        ...design.complications.map(
            ({ id }): Step =>
                (stamp) =>
                    events.complicationTriggeredEvent(stamp, id, HOLDER),
        ),
        (stamp) =>
            events.complicationResolvedEvent(stamp, { complication: 'curious-porter', degree: 'failure', pc: 'pc1' }),
        (stamp) =>
            events.complicationGroupResolvedEvent(stamp, { complication: 'roll-call', successes: 1, rollers: 4 }),
        (stamp) =>
            events.opportunityResultEvent(stamp, { opportunity: 'listen-at-the-stair', degree: 'success', pc: 'pc1' }),
        (stamp) => events.endRoundEvent(stamp),
        (stamp) => events.endRoundEvent(stamp),
        (stamp) => events.adjustApEvent(stamp, 'visible', FAR_PAST_FAILURE),
    ];
}

/** A second, short run that ends well, since one run cannot both fail and succeed. */
const toSuccess = (design: Design): Step[] => [
    (stamp) => events.startEvent(stamp, 'quiet-night'),
    ...design.objectives.map(
        ({ id }): Step =>
            (stamp) =>
                events.markObjectiveCompleteEvent(stamp, id),
    ),
];

/** One moment of a run: the state before and after an event, and the event's entry in the log. */
interface Moment {
    before: RunState;
    after: RunState;
    entry?: LogEntry;
}

function played(design: Design, steps: Step[]): Moment[] {
    let log: Log = {};
    let before = reduce(design, party, log);
    const moments: Moment[] = [{ before, after: before }];
    steps.forEach((step, index) => {
        const id = `e${index + 1}`;
        const event = step({ id, seq: index + 1, time: 1000 + index, user: 'gm' }, before);
        log = { ...log, [id]: withGrantSnapshot(design, party, log, event) };
        const after = reduce(design, party, log);
        const entry = after.log.find((candidate) => candidate.event.id === id);
        moments.push({ before, after, ...(entry && { entry }) });
        before = after;
    });
    return moments;
}

/** A marked design and every moment of its two runs, the opening of each included. */
export interface MarkedRun {
    design: Design;
    moments: Moment[];
}

const runOf = (design: Design): MarkedRun => ({
    design,
    moments: [...played(design, stepsOf(design)), ...played(design, toSuccess(design))],
});

/** The marked design with the numbers the example has, so that the run goes as a night at the table would. */
export const AS_WRITTEN = runOf(marked.design);
/** The same with telltale numbers. Its first hidden Awareness Points fail it; its surfaces are read all the same. */
export const WITH_TELLTALES = runOf(parsed(plantNumbers(marked.design, '', PLANTED)));
export const MARKED_RUNS = [AS_WRITTEN, WITH_TELLTALES];
