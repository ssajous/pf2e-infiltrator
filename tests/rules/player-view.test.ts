import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withGrantSnapshot } from '../../src/rules/grants';
import { preparationCard, shownPreparationResult, statusStrip } from '../../src/rules/player-view';
import { reduce } from '../../src/rules/reducer';
import type { Design, DesignInput } from '../../src/rules/schema/design';
import type { Log } from '../../src/rules/schema/run';
import { design as designOf, optionInput } from './helpers';
import {
    type Step,
    adjustAp,
    edgePointGrant,
    edgePointHolder,
    edgePointReveal,
    edgePointSpend,
    endRound,
    partyOf,
    preparationResult,
    start,
    timerStart,
} from './reducer/helpers';

// Everything a player surface shows goes through these three projections. The tests below try to get a secret
// through them: GM text, an Edge Point's truth, hidden Awareness Points, DCs, true degrees and hidden activities.
const party = partyOf(4, 5);
const everyone = { pcs: ['pc1', 'pc2', 'pc3', 'pc4'] };
const nobody = { pcs: [] };
const shown = { showVisibleAp: true };
const notShown = { showVisibleAp: false };

function logOf(design: Design, ...steps: Step[]): Log {
    return steps.reduce<Log>((log, step, index) => {
        const id = `e${index + 1}`;
        const event = step({ id, seq: index + 1, time: 1000 + index, user: 'gm' });
        return { ...log, [id]: withGrantSnapshot(design, party, log, event) };
    }, {});
}
const play = (design: Design, ...steps: Step[]) => reduce(design, party, logOf(design, ...steps));

const SECRET = 'ZZSECRET';
/** Numbers that appear nowhere else, so that finding one in the output means a secret number got through. */
const SECRET_DC = 90417;
const SECRET_HIDDEN_AP = 70913;
const GM_ONLY_TEXT = new Set(['gmText', 'gmTruth', 'successText', 'twists', 'payoff']);

/** The example design with a marker in every GM-only text, a telltale number in every DC and hidden amount. */
function plantSecrets(value: unknown, key = ''): unknown {
    if (typeof value === 'string') return GM_ONLY_TEXT.has(key) ? `${SECRET} ${key}` : value;
    if (Array.isArray(value)) return value.map((item) => plantSecrets(item, key));
    if (typeof value !== 'object' || value === null) return value;
    const node = value as Record<string, unknown>;
    if (key === 'dc') return { kind: 'fixed', value: SECRET_DC };
    if (key === 'hiddenAp') return { ...node, amount: SECRET_HIDDEN_AP };
    if (node.kind === 'ap' && node.pool === 'hidden') return { ...node, amount: SECRET_HIDDEN_AP };
    return Object.fromEntries(Object.entries(node).map(([name, child]) => [name, plantSecrets(child, name)]));
}

const journal = JSON.parse(readFileSync(new URL('../../examples/example-infiltration.json', import.meta.url), 'utf8'));
const planted = plantSecrets(journal.pages[0].system) as DesignInput;
// One activity is hidden, the library ids carry the marker, and every option has a DC to give away.
planted.preparation!.activities![3] = {
    ...planted.preparation!.activities![3],
    hidden: true,
    name: `${SECRET} hidden activity`,
};
const example = designOf({
    ...planted,
    edgeLibrary: planted.edgeLibrary!.map((entry) => ({ ...entry, id: `zzsecret-${entry.id}` })),
    preparation: JSON.parse(JSON.stringify(planted.preparation).replaceAll('"edgePoint":"', '"edgePoint":"zzsecret-')),
});

const prepared = [
    preparationResult({ activity: 'gain-contact', degree: 'success', pc: 'pc1' }),
    preparationResult({ activity: 'bribe-contact', degree: 'criticalFailure', pc: 'pc2' }),
    preparationResult({ activity: 'forge-documents', degree: 'failure', pc: 'pc3' }),
    preparationResult({ activity: 'scout-location', degree: 'criticalFailure', pc: 'pc4' }),
    preparationResult({ activity: 'gossip', degree: 'criticalFailure', pc: 'pc1' }),
];
const underway = [
    ...prepared,
    start('quiet-night'),
    edgePointGrant({
        name: 'Loose Lips',
        playerText: 'He knows a way',
        gmTruth: `${SECRET} he talks`,
        kind: 'leaky',
        hiddenAp: { amount: SECRET_HIDDEN_AP, when: 'spent' },
    }),
    timerStart('watch-sergeant'),
    timerStart('ledger-moved'),
    endRound(),
];

const everyProjection = (design: Design, steps: Step[], viewer = everyone, options = shown) => {
    const state = play(design, ...steps);
    return {
        strip: statusStrip(design, state, viewer, options),
        card: preparationCard(design, party),
        told: design.preparation.activities.flatMap(({ id }) =>
            (['criticalSuccess', 'success', 'failure', 'criticalFailure'] as const).map((degree) =>
                shownPreparationResult(design, { activity: id, degree }),
            ),
        ),
    };
};

describe('no secret passes through a projection', () => {
    const output = JSON.stringify(everyProjection(example, underway));

    it('plays a run that holds every kind of secret', () => {
        const state = play(example, ...underway);
        expect(state.ap.hidden).toBeGreaterThan(SECRET_HIDDEN_AP);
        expect(state.edgePoints.map(({ edgePoint }) => edgePoint.kind).sort()).toEqual([
            'cursed',
            'dud',
            'dud',
            'good',
            'leaky',
        ]);
        expect(state.timers['watch-sergeant'].status).toBe('running');
        expect(JSON.stringify(state)).toContain(SECRET);
    });

    it('carries no GM text, no Edge Point truth and no hidden activity', () => {
        expect(output).not.toContain(SECRET);
        expect(output.toLowerCase()).not.toContain('zzsecret');
    });

    it('carries no DC', () => {
        expect(output).not.toContain(String(SECRET_DC));
        expect(output).not.toMatch(/"dc"|beforeIncrease/);
    });

    it('carries no hidden Awareness Points: not the amount of an effect, not the pool, not the total', () => {
        const state = play(example, ...underway);
        expect(output).not.toContain(String(SECRET_HIDDEN_AP));
        expect(output).not.toContain(String(state.ap.hidden));
        expect(output).not.toContain(String(state.ap.total));
        expect(output).not.toMatch(/hidden|total/i);
    });

    it('carries nothing that tells a poisoned Edge Point from a good one', () => {
        expect(output).not.toMatch(/"dud"|"cursed"|"leaky"|poison|suggests|libraryId|grantedBy|"kind":"good"/);
    });

    it('carries no true degree, no attempts and no availability', () => {
        expect(output).not.toMatch(/fakeAs|attempt|available|succeeded|"results"|"shown"/);
    });

    it('carries no effect, no target id and no state of the run beyond what a card shows', () => {
        expect(output).not.toMatch(/"effects"|"targets"|"spent"|"status"|"orphans"|"log"/);
    });
});

describe('the shape of each projection', () => {
    const { strip, card, told } = everyProjection(example, underway);

    it('gives the status strip only its four parts', () => {
        expect(Object.keys(strip).sort()).toEqual(['band', 'edgePoints', 'timers', 'visibleAp']);
        expect(Object.keys(strip.band ?? {}).sort()).toEqual(['name', 'playerText']);
    });

    it('gives an Edge Point its id, name, player text, restriction text and holder, and nothing else', () => {
        const keys = new Set(strip.edgePoints.flatMap((edgePoint) => Object.keys(edgePoint)));
        expect([...keys].sort()).toEqual(['holder', 'id', 'name', 'playerText', 'restriction']);
        expect(
            strip.edgePoints.every(({ restriction }) => restriction === undefined || typeof restriction === 'string'),
        ).toBe(true);
    });

    it('gives a timer its player text and its rounds left, and nothing else', () => {
        expect(strip.timers).toEqual([{ playerText: 'A runner slipped out of the side door.', roundsLeft: 2 }]);
    });

    it('gives a preparation activity and its options only what the card prints', () => {
        const activityKeys = new Set(card.flatMap((activity) => Object.keys(activity)));
        expect([...activityKeys].sort()).toEqual(['cost', 'id', 'name', 'options', 'requirements', 'traits', 'uuid']);
        const optionKeys = new Set(card.flatMap(({ options }) => options.flatMap((option) => Object.keys(option))));
        expect([...optionKeys].sort()).toEqual(['approach', 'difficulty', 'id', 'roll', 'secret']);
    });

    it('gives a shown result the activity, the degree shown and its player text, and nothing else', () => {
        const keys = new Set(told.flatMap((result) => Object.keys(result ?? {})));
        expect([...keys].sort()).toEqual(['activity', 'degree', 'name', 'playerText']);
    });
});

describe('the status strip', () => {
    const pass = {
        name: 'A Pass',
        playerText: 'Stamped and signed',
        restriction: { text: 'On the wharf', targets: ['wharf-door'] },
    };
    const truths = [
        { gmTruth: 'Genuine', kind: 'good' as const },
        { gmTruth: 'Worthless', kind: 'dud' as const },
        { gmTruth: 'A trap', kind: 'cursed' as const },
        { gmTruth: 'It is watched', kind: 'leaky' as const, hiddenAp: { amount: 3, when: 'spent' as const } },
    ];
    const design = designOf(journal.pages[0].system);
    const stripWith = (steps: Step[], viewer = everyone, options = notShown) =>
        statusStrip(design, play(design, start('quiet-night'), ...steps), viewer, options);

    it('shows the same strip, byte for byte, whatever the Edge Point really is', () => {
        const strips = truths.map((truth) =>
            JSON.stringify(stripWith([edgePointGrant({ ...pass, ...truth }, undefined, 'pc2')])),
        );
        expect(new Set(strips).size).toBe(1);
        expect(JSON.parse(strips[0]).edgePoints).toEqual([
            { id: 'e2', name: 'A Pass', playerText: 'Stamped and signed', restriction: 'On the wharf', holder: 'pc2' },
        ]);
    });

    it('shows the same strip whatever hidden Awareness Points there are, as long as the band is the same', () => {
        const withHidden = (amount: number) =>
            JSON.stringify(stripWith([adjustAp('visible', 1), adjustAp('hidden', amount)], everyone, shown));
        expect(withHidden(0)).toBe(withHidden(2));
        expect(JSON.parse(withHidden(2))).toMatchObject({ band: { name: 'Calm' }, visibleAp: 1 });
    });

    it('lets hidden Awareness Points move the band it names, which is all a player learns of them', () => {
        const strip = stripWith([adjustAp('hidden', 4)], everyone, shown);
        expect(strip.band).toEqual({
            name: 'Uneasy',
            playerText: 'Heads turn at small noises, and doors are being checked.',
        });
        expect(strip.visibleAp).toBe(0);
    });

    it('shows the visible Awareness Points only when asked to', () => {
        expect(stripWith([adjustAp('visible', 3)], everyone, shown).visibleAp).toBe(3);
        expect('visibleAp' in stripWith([adjustAp('visible', 3)], everyone, notShown)).toBe(false);
    });

    it('shows the truth of an Edge Point revealed to everyone, to every viewer', () => {
        const steps = [edgePointGrant({ ...pass, ...truths[2] }, undefined, 'pc2'), edgePointReveal('e2', 'everyone')];
        const truth = { kind: 'cursed', gmTruth: 'A trap' };
        expect(stripWith(steps, { pcs: ['pc1'] }).edgePoints[0].truth).toEqual(truth);
        expect(stripWith(steps, nobody).edgePoints[0].truth).toEqual(truth);
    });

    it('shows the truth of an Edge Point revealed to its holder to the holder only', () => {
        const steps = [edgePointGrant({ ...pass, ...truths[1] }, undefined, 'pc2'), edgePointReveal('e2', 'holder')];
        expect(stripWith(steps, { pcs: ['pc2'] }).edgePoints[0].truth).toEqual({ kind: 'dud', gmTruth: 'Worthless' });
        expect(stripWith(steps, { pcs: ['pc3', 'pc2'] }).edgePoints[0].truth).toBeDefined();

        const unrevealed = [edgePointGrant({ ...pass, ...truths[1] }, undefined, 'pc2')];
        for (const viewer of [{ pcs: ['pc1'] }, { pcs: ['pc3', 'pc4'] }, nobody]) {
            expect(JSON.stringify(stripWith(steps, viewer))).toBe(JSON.stringify(stripWith(unrevealed, viewer)));
        }
    });

    it('never shows what a leaky Edge Point costs, even once it is revealed', () => {
        const steps = [edgePointGrant({ ...pass, ...truths[3] }), edgePointReveal('e2', 'everyone')];
        expect(stripWith(steps).edgePoints[0]).toEqual({
            id: 'e2',
            name: 'A Pass',
            playerText: 'Stamped and signed',
            restriction: 'On the wharf',
            truth: { kind: 'leaky', gmTruth: 'It is watched' },
        });
    });

    it('keeps a reveal with the PC it was made to, whoever holds the Edge Point later', () => {
        const told = [edgePointGrant({ ...pass, ...truths[1] }, undefined, 'pc2'), edgePointReveal('e2', 'holder')];
        const passedOn = [...told, edgePointHolder('e2', 'pc4')];
        expect(stripWith(passedOn, { pcs: ['pc2'] }).edgePoints[0].truth).toBeDefined();
        expect(stripWith(passedOn, { pcs: ['pc4'] }).edgePoints[0].truth).toBeUndefined();

        const givenUp = [...told, edgePointHolder('e2')];
        expect(stripWith(givenUp, { pcs: ['pc2'] }).edgePoints[0].truth).toBeDefined();
        for (const viewer of [{ pcs: ['pc1'] }, { pcs: ['pc3', 'pc4'] }, nobody]) {
            expect(stripWith(givenUp, viewer).edgePoints[0].truth).toBeUndefined();
        }
    });

    it('lists the Edge Points the party still has, not the ones it has spent', () => {
        const steps = [
            edgePointGrant({ ...pass, ...truths[0] }),
            edgePointGrant({ ...pass, ...truths[1], name: 'Another' }),
            edgePointSpend('e2'),
        ];
        expect(stripWith(steps).edgePoints.map(({ name }) => name)).toEqual(['Another']);
    });

    it('lists a running timer that has player text, and no other', () => {
        expect(stripWith([timerStart('watch-sergeant'), timerStart('ledger-moved')]).timers).toEqual([
            { playerText: 'A runner slipped out of the side door.', roundsLeft: 3 },
        ]);
        const fired = [timerStart('watch-sergeant'), endRound(), endRound(), endRound()];
        expect(stripWith(fired).timers).toEqual([]);
        expect(stripWith([]).timers).toEqual([]);
    });

    it('names no band while the run is in none', () => {
        const late = designOf({
            awareness: { failAt: 9, bands: [{ id: 'late', name: 'Late', thresholds: [{ id: 'late-1', from: 3 }] }] },
        });
        expect('band' in statusStrip(late, play(late), everyone, shown)).toBe(false);
    });
});

describe('the preparation result a player is shown', () => {
    const design = designOf(journal.pages[0].system);
    const shownFor = (activity: string, degree: 'criticalSuccess' | 'success' | 'failure' | 'criticalFailure') =>
        shownPreparationResult(design, { activity, degree });

    it('shows a true result as it is, with the player text of its degree', () => {
        expect(shownFor('bribe-contact', 'success')).toEqual({
            activity: 'bribe-contact',
            name: 'Bribe Contact',
            degree: 'success',
            playerText: 'Your contact comes through.',
        });
    });

    it('shows a faked result exactly as the result it is faked as', () => {
        const real = JSON.stringify(shownFor('bribe-contact', 'success'));
        expect(JSON.stringify(shownFor('bribe-contact', 'failure'))).toBe(real);
        expect(JSON.stringify(shownFor('bribe-contact', 'criticalFailure'))).toBe(real);
        expect(JSON.stringify(shownFor('gossip', 'criticalFailure'))).toBe(
            JSON.stringify(shownFor('gossip', 'failure')),
        );
        expect(shownFor('gossip', 'failure')?.playerText).toBe('Nobody has much to say.');
    });

    it('shows a degree the design wrote no result for, with no text', () => {
        expect(shownFor('gain-contact', 'failure')).toEqual({
            activity: 'gain-contact',
            name: 'Gain Contact',
            degree: 'failure',
            playerText: '',
        });
    });

    it('shows nothing of a hidden activity, and nothing of one the design lacks', () => {
        const hidden = designOf({
            preparation: {
                activities: [{ id: 'spy', name: 'Spy', hidden: true, results: { success: { playerText: 'Done' } } }],
            },
        });
        expect(shownPreparationResult(hidden, { activity: 'spy', degree: 'success' })).toBeUndefined();
        expect(shownFor('nowhere', 'success')).toBeUndefined();
    });

    it('leaves a faked result and a real one looking the same on the status strip too', () => {
        const stripAfter = (activity: string, degree: 'success' | 'failure' | 'criticalFailure') => {
            const state = play(design, preparationResult({ activity, degree, pc: 'pc2' }), start('quiet-night'));
            return JSON.stringify(statusStrip(design, state, everyone, shown));
        };
        expect(stripAfter('bribe-contact', 'failure')).toBe(stripAfter('bribe-contact', 'success'));
        expect(stripAfter('forge-documents', 'failure')).toBe(stripAfter('forge-documents', 'success'));
        expect(stripAfter('scout-location', 'criticalFailure')).toBe(stripAfter('scout-location', 'success'));
    });
});

describe('the Preparation card', () => {
    // The second option closes and gets easier once Scout has truly succeeded: a design that would give a faked
    // result away if the card followed the run.
    const scouted = { kind: 'activitySucceeded', activity: 'scout' };
    const cardDesign = (dc: number) =>
        designOf({
            preparation: {
                activities: [
                    {
                        id: 'scout',
                        name: 'Scout',
                        uuid: 'Compendium.pf2e.actionspf2e.Item.EcDcowQ8vS6cEfXd',
                        traits: ['downtime', 'secret'],
                        cost: 'A day',
                        requirements: { text: 'A contact', condition: { kind: 'activitySucceeded', activity: 'spy' } },
                        options: [
                            optionInput('watch', {
                                dc: { kind: 'fixed', value: dc },
                                difficulty: 'harder',
                                approach: 'Watch the house',
                            }),
                            optionInput('ask', {
                                closedWhen: scouted,
                                dcOverrides: [{ when: scouted, dc: { kind: 'level', adjustment: 'veryEasy' } }],
                            }),
                        ],
                        results: {
                            success: { gmText: 'gm', playerText: 'You know the rounds.' },
                            failure: { fakeAs: 'success' },
                        },
                    },
                    { id: 'spy', name: 'Spy', hidden: true },
                ],
            },
        });
    const design = cardDesign(17);

    it('lists what the card prints of each activity that is not hidden', () => {
        expect(preparationCard(design, party)).toEqual([
            {
                id: 'scout',
                name: 'Scout',
                uuid: 'Compendium.pf2e.actionspf2e.Item.EcDcowQ8vS6cEfXd',
                traits: ['downtime', 'secret'],
                cost: 'A day',
                requirements: 'A contact',
                options: [
                    {
                        id: 'watch',
                        roll: { kind: 'skill', skill: 'stealth' },
                        approach: 'Watch the house',
                        difficulty: 'harder',
                        secret: true,
                    },
                    {
                        id: 'ask',
                        roll: { kind: 'skill', skill: 'stealth' },
                        approach: '',
                        difficulty: 'none',
                        secret: true,
                    },
                ],
            },
        ]);
    });

    it('tags an option by its own DC against the level of the party', () => {
        const tagged = (level: number) => preparationCard(cardDesign(20), partyOf(4, level))[0].options[1].difficulty;
        expect(tagged(5)).toBe('none');
        const fixed = designOf({
            preparation: {
                activities: [{ id: 'a', name: 'A', options: [optionInput('o', { dc: { kind: 'fixed', value: 20 } })] }],
            },
        });
        expect(preparationCard(fixed, partyOf(4, 3))[0].options[0].difficulty).toBe('harder');
        expect(preparationCard(fixed, partyOf(4, 9))[0].options[0].difficulty).toBe('easier');
    });

    it('is the same card, byte for byte, whatever the DC is', () => {
        const card = (dc: number) => JSON.stringify(preparationCard(cardDesign(dc), party));
        expect(card(12)).toBe(card(31));
    });

    it('cannot follow the run, so a real success and a failure faked as one leave the same card', () => {
        const real = play(design, preparationResult({ activity: 'scout', degree: 'success', pc: 'pc1' }));
        const faked = play(design, preparationResult({ activity: 'scout', degree: 'failure', pc: 'pc1' }));
        // The run does tell the two apart: the option has closed and its DC has dropped only after the real success.
        expect(real.preparation.activities.scout.options.ask).toMatchObject({ closed: true, dc: { value: 15 } });
        expect(faked.preparation.activities.scout.options.ask).toMatchObject({ closed: false, dc: { value: 20 } });
        // The card is given the design and the party and nothing of the run, so it has no way to show it.
        expect(preparationCard).toHaveLength(2);
        expect(preparationCard(design, party)[0].options.map(({ id }) => id)).toEqual(['watch', 'ask']);
    });
});
