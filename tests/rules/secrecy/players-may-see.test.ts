import { describe, expect, it } from 'vitest';
import { describeDesignFields } from '../../../src/rules/fields';
import type { Field } from '../../../src/rules/fields/description';
import { visitFields } from '../../../src/rules/fields/walk';
import { statusStrip } from '../../../src/rules/player-view';
import type { HeldEdgePoint } from '../../../src/rules/reducer/state';
import {
    AS_WRITTEN,
    HOLDER,
    MARKED_RUNS,
    PLANTED,
    TELLTALE,
    VIEWERS,
    VIEWER_NAMES,
    WITH_TELLTALES,
    fieldOf,
    fieldsIn,
    isToldTo,
    markedFields,
    numbersIn,
} from './marked-run';
import { PLAYERS_MAY_SEE, matches } from './players-may-see';
import {
    bandsToldWhilePreparing,
    hiddenApPrinted,
    leaks,
    libraryIdsShown,
    neverShown,
    numbersShown,
    ofTheRules,
    rowsFor,
    withheldShown,
} from './checks';
import { CARD_KINDS_SHOWN, EVERY_CARD_KIND, SHOWN } from './surfaces';

const description = describeDesignFields();
const { design, moments } = AS_WRITTEN;
const isMarker = (value: unknown): boolean => typeof value === 'string' && fieldsIn(value).length === 1;

/** Every free-text field the description of a design has, with where it is described. */
function describedTexts(): Map<Field, string> {
    const texts = new Map<Field, string>();
    const seen = new Set<Field>();
    const walk = (field: Field, where: string): void => {
        if (seen.has(field)) return;
        seen.add(field);
        if (field.control === 'text') texts.set(field, where);
        if (field.control === 'list') walk(field.item, `${where}[]`);
        if (field.control === 'byKey') walk(field.value, `${where}.*`);
        if (field.control === 'oneOf')
            field.alternatives.forEach(({ field: one }, nth) => walk(one, `${where}|${nth}`));
        if (field.control === 'group')
            Object.entries(field.fields).forEach(([name, one]) => walk(one, `${where}.${name}`));
        if (field.control === 'kindSwitch') {
            Object.entries(field.shared).forEach(([name, one]) => walk(one, `${where}.${name}`));
            for (const { kind, fields } of field.kinds) {
                Object.entries(fields).forEach(([name, one]) => walk(one, `${where}<${kind}>.${name}`));
            }
        }
    };
    walk(description.root, 'design');
    Object.entries(description.definitions).forEach(([name, field]) => walk(field, `#${name}`));
    return texts;
}

describe('the marked design', () => {
    it('holds a marked value for every free-text field the schema describes, so that no new one goes unread', () => {
        const marked = new Set<unknown>();
        visitFields(description, design, ({ shape, value }) => {
            if (shape.control === 'text' && isMarker(value)) marked.add(shape);
        });
        const texts = describedTexts();
        expect(texts.size).toBeGreaterThan(50);
        expect([...texts].filter(([field]) => !marked.has(field)).map(([, where]) => where)).toEqual([]);
    });

    it('leaves no text unmarked but a trait that changes a roll and the player text one timer goes without', () => {
        const unmarked: string[] = [];
        visitFields(description, design, ({ shape, value, path }) => {
            if (shape.control === 'text' && !isMarker(value))
                unmarked.push(`${fieldOf(path)}=${JSON.stringify(value)}`);
        });
        expect([...new Set(unmarked)].sort()).toEqual([
            'preparation.activities[].traits[]="secret"',
            'timers[].playerText=""',
        ]);
    });

    it('has no string that the description of its fields does not reach', () => {
        const reached = new Set<string>();
        visitFields(description, design, ({ shape, path }) => {
            reached.add(path.join('/'));
            if (shape.control === 'kindSwitch') reached.add([...path, shape.discriminator].join('/'));
        });
        const strings: string[] = [];
        const collect = (value: unknown, path: PropertyKey[]): void => {
            if (typeof value === 'string') strings.push(path.join('/'));
            else if (Array.isArray(value)) value.forEach((item, index) => collect(item, [...path, index]));
            else if (value && typeof value === 'object') {
                Object.entries(value).forEach(([key, inner]) => collect(inner, [...path, key]));
            }
        };
        collect(design, []);
        expect(strings.filter((path) => !reached.has(path))).toEqual([]);
    });

    it('has, in its telltale copy, a number found nowhere else in every DC, hidden amount and IP need', () => {
        const text = JSON.stringify(WITH_TELLTALES.design);
        expect(Object.values(PLANTED).every((count) => count > 0)).toBe(true);
        expect(numbersIn(text).sort()).toEqual(Object.keys(TELLTALE).sort());
        expect(text).not.toMatch(/"dc":\{"kind":"(?!fixed")/);
        expect(text).not.toMatch(/"ip":(?!3\d{4}\b)/);
        expect(text).not.toMatch(/"pool":"hidden","amount":(?!7\d{4}\b)|"amount":(?!7\d{4}\b)\d+,"pool":"hidden"/);
        expect(numbersIn(JSON.stringify(design))).toEqual([]);
    });
});

describe('the marked run', () => {
    const failed = moments.filter(({ after }) => after.failed);
    const final = failed[0].after;
    const kindsOf = (wanted: (held: HeldEdgePoint) => boolean): string[] =>
        [...new Set(final.edgePoints.filter(wanted).map(({ edgePoint }) => edgePoint.kind))].sort();
    const EVERY_KIND = ['cursed', 'dud', 'good', 'leaky'];

    it('has no step that the run declined or that names something the design lacks', () => {
        const openings = moments.filter(({ entry }) => !entry);
        expect(openings).toHaveLength(2);
        expect(
            moments.filter(({ entry }) => entry?.declined || entry?.missing).map(({ entry }) => entry?.event),
        ).toEqual([]);
    });

    it('fails at its last step and not before, and its second run succeeds', () => {
        expect(failed).toHaveLength(1);
        expect(moments.some(({ after }) => after.succeeded)).toBe(true);
    });

    it('reaches a band above the first while it prepares, by the hidden Awareness Points of a faked result', () => {
        const [first] = design.awareness.bands;
        const crossings = moments.filter(
            ({ before, after }) => after.phase === 'preparation' && before.awareness.band !== after.awareness.band,
        );
        expect(crossings.map(({ before }) => before.awareness.band)).toEqual([first.id]);
        const { event } = crossings[0].entry ?? {};
        const result =
            event?.kind === 'preparationResult'
                ? design.preparation.activities.find(({ id }) => id === event.activity)?.results[event.degree]
                : undefined;
        expect(result?.fakeAs).toBeDefined();
        expect(result?.effects.some((effect) => effect.kind === 'ap' && effect.pool === 'hidden')).toBe(true);
    });

    it('goes through every band', () => {
        const reached = new Set(moments.map(({ after }) => after.awareness.band));
        expect(design.awareness.bands.filter(({ id }) => !reached.has(id))).toEqual([]);
    });

    it('shows every kind of card, and has a card for everything but an objective that is a heading only', () => {
        expect(CARD_KINDS_SHOWN).toEqual(EVERY_CARD_KIND);
        const cards = SHOWN.filter(({ surface }) => surface.startsWith('playerCard '));
        const empty = cards.filter(({ text }) => text === '');
        expect([...new Set(empty.map(({ surface }) => surface))]).toEqual(['playerCard objective']);
        expect(cards.some(({ surface, text }) => surface === 'playerCard objective' && text !== '')).toBe(true);
    });

    it('holds an Edge Point of each kind unspent and untold, spent, told to its holder and told to everyone', () => {
        expect(kindsOf((held) => !held.spent && !held.revealedTo)).toEqual(EVERY_KIND);
        expect(kindsOf((held) => held.spent)).toEqual(EVERY_KIND);
        expect(kindsOf((held) => Array.isArray(held.revealedTo) && held.revealedTo.includes(HOLDER))).toEqual(
            EVERY_KIND,
        );
        expect(kindsOf((held) => held.revealedTo === 'everyone')).toEqual(EVERY_KIND);
    });

    it('holds Edge Points written out in place: a poisoned one long untold, one spent and one told to everyone', () => {
        const inPlace = ({ libraryId }: HeldEdgePoint): boolean => !libraryId;
        const untold = (held: HeldEdgePoint): boolean =>
            inPlace(held) && held.poisoned && !held.spent && !held.revealedTo;
        expect(moments.filter(({ after }) => after.edgePoints.some(untold)).length).toBeGreaterThan(10);
        expect(final.edgePoints.some((held) => inPlace(held) && held.spent)).toBe(true);
        expect(final.edgePoints.some((held) => inPlace(held) && held.revealedTo === 'everyone')).toBe(true);
    });

    it('has a faked result, and a result shown as it was rolled at every degree', () => {
        const results = Object.values(final.preparation.activities).flatMap((activity) => activity.results);
        expect(results.some((result) => result.shown !== result.degree)).toBe(true);
        const told = results.filter((result) => result.shown === result.degree).map(({ degree }) => degree);
        expect([...new Set(told)].sort()).toEqual(['criticalFailure', 'criticalSuccess', 'failure', 'success']);
    });

    it('has an objective hidden from the start and one hidden for a while, and a hidden activity', () => {
        const [first, second] = design.objectives;
        expect(moments[0].after.objectives[second.id].hidden).toBe(true);
        expect(moments[0].after.objectives[first.id].hidden).toBe(false);
        expect(moments.some(({ after }) => after.objectives[first.id].hidden)).toBe(true);
        expect(final.objectives[first.id].hidden).toBe(false);
        expect(design.preparation.activities.filter(({ hidden }) => hidden)).toHaveLength(1);
    });

    it('has a closed option, a locked obstacle, and a timer with player text and one without', () => {
        const [first, second] = design.obstacles;
        expect(final.obstacles[first.id].options[first.options[0].id].closed).toBe(true);
        expect(final.obstacles[second.id].status).toBe('locked');
        expect(design.timers.map(({ playerText }) => playerText !== '').sort()).toEqual([false, true]);
    });
});

describe('what the rules show a player', () => {
    const shown = SHOWN;

    it('is only what the table lets that surface show, for the holder, for another PC and for nobody', () => {
        expect(leaks(shown)).toEqual([]);
    });

    it('says nothing of a band while the run prepares, and names the band once the infiltration has begun', () => {
        expect(bandsToldWhilePreparing(shown)).toEqual([]);
        const strips = shown.filter(({ surface }) => surface === 'statusStrip');
        const withABandLine = ({ text }: { text: string }): boolean => text.includes('"band"');
        expect(strips.some(({ preparing }) => preparing)).toBe(true);
        expect(strips.filter(({ preparing }) => preparing).some(withABandLine)).toBe(false);
        expect(strips.filter(({ preparing }) => !preparing).every(withABandLine)).toBe(true);
    });

    it('is nothing of what is hidden or closed, no text of a faked result, and no truth nobody revealed', () => {
        expect(withheldShown(shown)).toEqual([]);
    });

    it('gives a viewer the truth of exactly the unspent Edge Points revealed to them, at every moment', () => {
        let toldToTheHolderAlone = 0;
        for (const run of MARKED_RUNS) {
            for (const { after } of run.moments) {
                const truthsFor = (viewer: (typeof VIEWER_NAMES)[number]): string[] =>
                    statusStrip(run.design, after, VIEWERS[viewer], { showVisibleAp: false })
                        .edgePoints.filter(({ truth }) => truth !== undefined)
                        .map(({ id }) => id);
                for (const viewer of VIEWER_NAMES) {
                    const revealed = after.edgePoints.filter((held) => !held.spent && isToldTo(held, viewer));
                    expect(truthsFor(viewer)).toEqual(revealed.map(({ id }) => id));
                }
                toldToTheHolderAlone += truthsFor('holder').length - truthsFor('other').length;
            }
        }
        expect(toldToTheHolderAlone).toBeGreaterThan(0);
    });

    it('carries a DC only inside the markup of a roll link, and no other telltale number anywhere', () => {
        expect(numbersShown(shown)).toEqual([]);
        const links = shown.filter(({ surface }) => surface === 'wayLink');
        expect(links.some(({ text }) => numbersIn(text).includes('dc'))).toBe(true);
        const outsideTheMarkup = links.map(({ text }) => text.replace(/\[[^\]]*\]/g, ''));
        expect(outsideTheMarkup.flatMap(numbersIn)).toEqual([]);
    });

    it('never prints the hidden Awareness Points or the total they are part of', () => {
        expect(shown.some(({ state }) => state.ap.hidden > TELLTALE.hiddenAp)).toBe(true);
        expect(hiddenApPrinted(shown)).toEqual([]);
    });

    it('never carries the id of a library Edge Point', () => {
        expect(libraryIdsShown(shown)).toEqual([]);
    });

    it('is produced on every surface the table has a row for, and on no other', () => {
        const surfaces = [...new Set(shown.map(({ surface }) => surface))].sort();
        const rows = [...new Set(rowsFor(PLAYERS_MAY_SEE, ofTheRules).map(({ on }) => on))].sort();
        expect(surfaces).toEqual(rows);
    });

    it('uses every field of its rows, so that the table allows nothing nobody has looked at', () => {
        expect(neverShown(shown, rowsFor(PLAYERS_MAY_SEE, ofTheRules))).toEqual([]);
    });
});

// What the planted-secret tests of the projections looked for beside text: the keys and words of the GM's side of a
// design and of the state of a run.
describe('what a player surface is made of', () => {
    const shown = SHOWN.filter(({ surface }) => surface !== 'wayLink');
    const isCard = (surface: string): boolean => surface.startsWith('playerCard ');
    const carrying = (pattern: RegExp, picked = shown): string[] =>
        [...new Set(picked.filter(({ text }) => pattern.test(text)).map(({ surface }) => surface))].sort();

    it('has no DC, no hidden or total Awareness Points and no GM text under any name', () => {
        expect(carrying(/"dc"|beforeIncrease|hidden|total|gmText|twists|payoff|"results"/i)).toEqual([]);
    });

    it('has, off the cards, no true degree, no attempts, no effect and no state of the run', () => {
        const offTheCards = shown.filter(({ surface }) => !isCard(surface));
        expect(carrying(/fakeAs|attempt|available|succeeded|"shown"/, offTheCards)).toEqual([]);
        expect(carrying(/"effects"|"targets"|"spent"|"status"|"orphans"|"log"/, offTheCards)).toEqual([]);
    });

    it('tells a poisoned Edge Point from a good one only to a viewer told its truth', () => {
        const untold = shown.filter(({ told }) => !told);
        const tells = /"dud"|"cursed"|"leaky"|poison|suggests|libraryId|grantedBy|"kind":"good"|gmTruth/;
        expect(untold.some(({ state }) => state.edgePoints.some(({ poisoned }) => poisoned))).toBe(true);
        expect(carrying(tells, untold)).toEqual([]);
    });
});

describe('the table of what players may see', () => {
    it('names only fields the marked design has', () => {
        const fields = markedFields();
        const unknown = PLAYERS_MAY_SEE.flatMap(({ on, fields: patterns }) =>
            patterns
                .filter((pattern) => !fields.some((field) => matches(pattern, field)))
                .map((pattern) => `${on}: ${pattern}`),
        );
        expect(unknown).toEqual([]);
    });
});
