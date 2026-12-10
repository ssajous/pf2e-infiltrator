// Everything the rules show a player, taken at every moment of the marked runs and for each viewer.
import { type PlayerCard, cardTitle, playerCard, wayLink } from '../../../src/rules/player-cards';
import { preparationCard, shownPreparationResult, statusStrip } from '../../../src/rules/player-view';
import type { RunState } from '../../../src/rules/reducer/state';
import { CARD_KINDS, type CardSubject } from '../../../src/rules/schema/card';
import type { Design } from '../../../src/rules/schema/design';
import { MARKED_RUNS, type MarkedRun, VIEWERS, VIEWER_NAMES, type ViewerName, party } from './marked-run';
import { type Shown, shownTo } from './checks';

const subjectsOf = (design: Design): CardSubject[] => [
    ...design.obstacles.map(({ id }) => ({ kind: 'obstacle' as const, id })),
    ...design.complications.map(({ id }) => ({ kind: 'complication' as const, id })),
    ...design.opportunities.map(({ id }) => ({ kind: 'opportunity' as const, id })),
    ...design.objectives.map(({ id }) => ({ kind: 'objective' as const, id })),
    { kind: 'preparation' },
    { kind: 'howItWorks' },
];

interface Way {
    element: string;
    option: string;
}

/** The ways through that a card lists, whichever kind of card it is, for the roll link of each. */
function waysOn(card: PlayerCard | undefined): Way[] {
    const listed = (card ?? {}) as {
        ways?: Way[];
        routes?: { ways: Way[] }[];
        activities?: { id: string; options: { id: string }[] }[];
    };
    return [
        ...(listed.ways ?? []),
        ...(listed.routes ?? []).flatMap((route) => route.ways),
        ...(listed.activities ?? []).flatMap(({ id, options }) =>
            options.map((option) => ({ element: id, option: option.id })),
        ),
    ];
}

const LINK_CONTEXT = { runId: 'RUN', label: 'Roll', sluggify: (text: string) => text.toLowerCase() };

function shownAt(design: Design, state: RunState, viewer: ViewerName): Shown[] {
    const show = shownTo(design, state, viewer);
    const who = VIEWERS[viewer];
    const strips = [true, false].map((showVisibleAp) =>
        show('statusStrip', statusStrip(design, state, who, { showVisibleAp })),
    );
    const cards = subjectsOf(design).flatMap((subject) => {
        const card = playerCard(design, state, party, subject, who);
        return [
            show(`playerCard ${subject.kind}`, card),
            show(`cardTitle ${subject.kind}`, cardTitle(design, state, subject)),
            ...waysOn(card).map((way) => show('wayLink', wayLink(design, state, way, LINK_CONTEXT))),
        ];
    });
    return [...strips, ...cards];
}

const DEGREES = ['criticalSuccess', 'success', 'failure', 'criticalFailure'] as const;

/** What does not follow the run: the Preparation card, and what is told of each activity at each degree rolled. */
function shownOfTheDesign(design: Design, opening: RunState, viewer: ViewerName): Shown[] {
    const show = shownTo(design, opening, viewer);
    const results = design.preparation.activities.flatMap(({ id }) =>
        DEGREES.map((degree) => shownPreparationResult(design, { activity: id, degree })),
    );
    return [show('preparationCard', preparationCard(design, party)), show('shownPreparationResult', results)];
}

const shownBy = ({ design, moments }: MarkedRun): Shown[] =>
    VIEWER_NAMES.flatMap((viewer) => [
        ...shownOfTheDesign(design, moments[0].after, viewer),
        ...moments.flatMap(({ after }) => shownAt(design, after, viewer)),
    ]);

/** Everything the rules show a player over the marked runs, to each of the three viewers. */
export const SHOWN: Shown[] = MARKED_RUNS.flatMap(shownBy);

/** The kinds of card the runs show, to hold against every kind there is. */
export const CARD_KINDS_SHOWN = [...new Set(subjectsOf(MARKED_RUNS[0].design).map(({ kind }) => kind))].sort();
export const EVERY_CARD_KIND = [...CARD_KINDS].sort();
