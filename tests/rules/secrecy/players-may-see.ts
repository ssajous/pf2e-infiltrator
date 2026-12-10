// THE DEFINITION OF WHAT PLAYERS MAY SEE.
//
// Each row says: this player surface may show the text of these design fields. Nothing else of a design may reach
// a player: every free-text field of a design is marked (`marked-run.ts`), and the tests fail for any marked field
// that turns up on a surface without a row here. So a new field is secret until someone adds a row, and adding a
// row is a decision about what players learn, to be made on purpose and reviewed as one.
//
// The rows are written from the design document (sections 9 and 11), not from what the code shows today. Where a
// row allows more than the document names (what a chat card calls its subject, the length of a round), that was
// decided on purpose.
//
// A field is named by its path in the design, with `[]` for every item of a list. `*` at the start stands for any
// place in the design that the rest of the path is found at: an Edge Point can be written into any effect, and every
// kind of element has check options.
import type { Telltale } from './marked-run';

export interface Row {
    /** The surface: a projection of the rules, or a public chat card. */
    on: string;
    /** Left out, every player may see it. With it, only a player the truth of an Edge Point was revealed to. */
    to?: 'a player it was revealed to';
    /** Left out, at any time. With it, never while the run prepares: a band then tells how a secret roll went. */
    once?: 'the infiltration has begun';
    fields: string[];
    /** The telltale numbers the surface may carry. Only a roll link carries one: the DC, inside its own markup. */
    numbers?: Telltale[];
}

/** Wherever an Edge Point is written: in the library, or in place in an effect that grants it. */
const ofAnEdgePoint = (...fields: string[]): string[] =>
    ['edgeLibrary[]', '*.effects[].edgePoint'].flatMap((edgePoint) => fields.map((field) => `${edgePoint}.${field}`));

const of = (element: string, ...fields: string[]): string[] => fields.map((field) => `${element}.${field}`);

const BAND = of('awareness.bands[]', 'name', 'playerText');
/** What is rolled, when the roll has a name of its own: a Lore, or a pf2e action and its variant. */
const WHAT_IS_ROLLED = ['roll.name', 'roll.action', 'roll.variant'];
/** A row of a Ways Through table. */
const waysThrough = (element: string): string[] => of(`${element}.options[]`, 'approach', ...WHAT_IS_ROLLED);
const OBSTACLE = [...of('obstacles[]', 'name', 'art', 'sizeNote', 'playerText'), ...waysThrough('obstacles[]')];
const OBJECTIVE_HEADING = of('objectives[]', 'name', 'playerText');
const ACTIVITY = [
    ...of('preparation.activities[]', 'name', 'uuid', 'traits[]', 'cost', 'requirements.text'),
    ...waysThrough('preparation.activities[]'),
];
/** The text of the degree players are shown, which is every degree but one faked as another. */
const SHOWN_RESULT = of(
    'preparation.activities[].results',
    'criticalSuccess.playerText',
    'success.playerText',
    'failure.playerText',
    'criticalFailure.playerText',
);

export const PLAYERS_MAY_SEE: Row[] = [
    // The strip at the top of a card: the band in words, the party's unspent Edge Points as they look, and a running
    // timer by its player text.
    { on: 'statusStrip', once: 'the infiltration has begun', fields: BAND },
    {
        on: 'statusStrip',
        fields: [...ofAnEdgePoint('name', 'playerText', 'restriction.text'), 'timers[].playerText'],
    },
    { on: 'statusStrip', to: 'a player it was revealed to', fields: ofAnEdgePoint('gmTruth') },

    // The cards. An obstacle's card carries its objective as a heading, and an objective's card lists its obstacles.
    { on: 'playerCard obstacle', fields: [...OBSTACLE, ...OBJECTIVE_HEADING] },
    { on: 'playerCard objective', fields: [...OBJECTIVE_HEADING, ...OBSTACLE] },
    {
        on: 'playerCard complication',
        fields: [...of('complications[]', 'name', 'art', 'playerText'), ...waysThrough('complications[]')],
    },
    {
        on: 'playerCard opportunity',
        fields: [...of('opportunities[]', 'name', 'art', 'playerText'), ...waysThrough('opportunities[]')],
    },
    { on: 'playerCard preparation', fields: ACTIVITY },
    { on: 'playerCard howItWorks', fields: ['howItWorks'] },
    { on: 'preparationCard', fields: ACTIVITY },

    // The title of a card's page, which is the name of what it shows. The run's own two cards have a fixed title.
    { on: 'cardTitle obstacle', fields: ['obstacles[].name'] },
    { on: 'cardTitle objective', fields: ['objectives[].name'] },
    { on: 'cardTitle complication', fields: ['complications[].name'] },
    { on: 'cardTitle opportunity', fields: ['opportunities[].name'] },
    { on: 'cardTitle preparation', fields: [] },
    { on: 'cardTitle howItWorks', fields: [] },

    // A roll link names what is rolled. It is the one place a DC goes: inside the link's own markup, which pf2e keeps
    // off a player's screen (`showDC:gm`).
    { on: 'wayLink', fields: of('*.options[]', ...WHAT_IS_ROLLED), numbers: ['dc'] },

    // What players are told of a preparation result: the activity, and the text of the degree they are shown.
    { on: 'shownPreparationResult', fields: ['preparation.activities[].name', ...SHOWN_RESULT] },

    // The public chat cards. A card names what it is about by the name players already see on a card or the strip.
    { on: 'chat preparationResult', fields: ['preparation.activities[].name', ...SHOWN_RESULT] },
    { on: 'chat bandChanged', once: 'the infiltration has begun', fields: BAND },
    // A new round is told with how long a round is in the fiction, when the design says.
    { on: 'chat roundEnded', fields: ['round'] },
    { on: 'chat timerStarted', fields: ['timers[].playerText'] },
    { on: 'chat timerFired', fields: ['timers[].playerText'] },
    { on: 'chat edgePointSpent', fields: ofAnEdgePoint('name', 'playerText') },
    { on: 'chat edgePointRevealed', to: 'a player it was revealed to', fields: ofAnEdgePoint('name', 'gmTruth') },
    { on: 'chat failed', fields: ['awareness.failure.playerText'] },
    { on: 'chat succeeded', fields: ['success.playerText'] },
    { on: 'chat complicationShown', fields: of('complications[]', 'name', 'playerText') },
];

/** Whether a field path of a row names a field of the design. */
export const matches = (pattern: string, field: string): boolean =>
    pattern.startsWith('*') ? field.endsWith(pattern.slice(1)) : pattern === field;

/** When and to whom something is shown, as far as a row of the table asks. */
export interface Showing {
    /** The truth of some Edge Point has been revealed to the viewer. */
    told: boolean;
    /** The run is still in its preparation phase. */
    preparing: boolean;
}

/** Whether the table lets a surface show a field of the design. */
export const mayShow = (surface: string, { told, preparing }: Showing, field: string): boolean =>
    PLAYERS_MAY_SEE.some(
        (row) =>
            row.on === surface &&
            (row.to === undefined || told) &&
            (row.once === undefined || !preparing) &&
            row.fields.some((pattern) => matches(pattern, field)),
    );

export const mayCarry = (surface: string, number: Telltale): boolean =>
    PLAYERS_MAY_SEE.some(({ on, numbers = [] }) => on === surface && numbers.includes(number));
