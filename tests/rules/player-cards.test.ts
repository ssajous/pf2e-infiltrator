import { describe, expect, it } from 'vitest';
import { cardDcs, cardTitle, playerCard, wayLink } from '../../src/rules/player-cards';
import { objectiveHiddenEvent } from '../../src/rules/events';
import { reduce } from '../../src/rules/reducer';
import type { CardSubject } from '../../src/rules/schema/card';
import type { Design } from '../../src/rules/schema/design';
import { design as designOf, optionInput } from './helpers';
import {
    SECRET,
    SECRET_DC,
    SECRET_HIDDEN_AP,
    everyone,
    example,
    journal,
    nobody,
    party,
    play,
    underway,
} from './planted-secrets';
import {
    type Step,
    adjustAp,
    complicationResolved,
    complicationTriggered,
    endRound,
    flagChange,
    logOf,
    markPcDone,
    opportunityResult,
    result,
    start,
} from './reducer/helpers';

const subjectsOf = (design: Design): CardSubject[] => [
    ...design.obstacles.map(({ id }) => ({ kind: 'obstacle' as const, id })),
    ...design.complications.map(({ id }) => ({ kind: 'complication' as const, id })),
    ...design.opportunities.map(({ id }) => ({ kind: 'opportunity' as const, id })),
    ...design.objectives
        .filter(({ completion }) => completion.kind === 'eachPcAnyOne')
        .map(({ id }) => ({ kind: 'objective' as const, id })),
    { kind: 'preparation' },
    { kind: 'howItWorks' },
];

const everyCard = (design: Design, steps: Step[], viewer = everyone) => {
    const state = play(design, ...steps);
    return subjectsOf(design).map((subject) => playerCard(design, state, party, subject, viewer));
};

describe('no secret passes through a card', () => {
    const cards = everyCard(example, [...underway, adjustAp('visible', 4), complicationTriggered('watch-patrol')]);
    const output = JSON.stringify(cards);

    it('projects a card for every element of the design', () => {
        expect(cards.every((card) => card !== undefined)).toBe(true);
        expect(cards.map((card) => card?.kind)).toContain('preparation');
    });

    it('carries no GM text, no hidden activity and no library id', () => {
        expect(output).not.toContain(SECRET);
        expect(output.toLowerCase()).not.toContain('zzsecret');
    });

    it('carries no DC and no hidden Awareness Points', () => {
        const state = play(example, ...underway);
        expect(output).not.toContain(String(SECRET_DC));
        expect(output).not.toMatch(/"dc"|beforeIncrease/);
        expect(output).not.toContain(String(SECRET_HIDDEN_AP));
        expect(output).not.toContain(String(state.ap.total));
        expect(output).not.toMatch(/hidden|total|gmText|gmTruth|twists|payoff|results/i);
    });
});

describe('the shape of each card', () => {
    const state = play(example, start('quiet-night'), adjustAp('visible', 4));
    const card = (subject: CardSubject, viewer = everyone) => playerCard(example, state, party, subject, viewer);
    const keys = (value: object | undefined) => Object.keys(value ?? {}).sort();
    const wayKeys = ['approach', 'difficulty', 'element', 'option', 'roll', 'secret'];

    it('lists exactly the fields spec section 9 names, kind by kind', () => {
        const obstacle = card({ kind: 'obstacle', id: 'wharf-door' }, { pcs: ['pc1'] });
        expect(keys(obstacle)).toEqual(
            [
                'art',
                'element',
                'heading',
                'kind',
                'name',
                'overcome',
                'playerText',
                'sizeNote',
                'viewerDone',
                'ways',
            ].sort(),
        );
        if (obstacle?.kind !== 'obstacle') expect.fail();
        expect(keys(obstacle.ways[0])).toEqual(wayKeys);
        expect(keys(obstacle.heading)).toEqual(['name', 'playerText']);
        expect(keys(card({ kind: 'complication', id: 'curious-porter' }))).toEqual(
            ['art', 'element', 'kind', 'name', 'playerText', 'resolved', 'rollers', 'ways'].sort(),
        );
        expect(keys(card({ kind: 'opportunity', id: 'listen-at-the-stair' }))).toEqual(
            ['art', 'done', 'element', 'kind', 'name', 'playerText', 'ways'].sort(),
        );
        const objective = card({ kind: 'objective', id: 'get-inside' }, { pcs: ['pc1'] });
        expect(keys(objective)).toEqual(['complete', 'element', 'heading', 'kind', 'routes', 'viewerDone']);
        if (objective?.kind !== 'objective') expect.fail();
        expect(keys(objective.routes[0])).toEqual(
            ['art', 'element', 'name', 'overcome', 'playerText', 'sizeNote', 'viewerDone', 'ways'].sort(),
        );
        expect(keys(card({ kind: 'preparation' }))).toEqual(['activities', 'kind']);
        expect(keys(card({ kind: 'howItWorks' }))).toEqual(['kind', 'text']);
    });

    it('says nothing of done to a viewer with no character in the party, and of a group obstacle to anyone', () => {
        expect(card({ kind: 'obstacle', id: 'wharf-door' }, nobody)).not.toHaveProperty('viewerDone');
        expect(card({ kind: 'obstacle', id: 'night-clerks' }, { pcs: ['pc1'] })).not.toHaveProperty('viewerDone');
        expect(card({ kind: 'objective', id: 'get-inside' }, nobody)).not.toHaveProperty('viewerDone');
        expect(card({ kind: 'obstacle', id: 'wharf-door' }, { pcs: ['outsider'] })).not.toHaveProperty('viewerDone');
        expect(card({ kind: 'objective', id: 'get-inside' }, { pcs: ['outsider'] })).not.toHaveProperty('viewerDone');
    });

    it('is undefined for an element the design does not have, and for an objective that has no card', () => {
        expect(card({ kind: 'objective', id: 'reach-the-ledger' })).toBeUndefined();
        expect(cardTitle(example, state, { kind: 'objective', id: 'reach-the-ledger' })).toBeUndefined();
        expect(card({ kind: 'obstacle', id: 'gone' })).toBeUndefined();
        expect(card({ kind: 'objective', id: 'gone' })).toBeUndefined();
    });
});

describe('what each player sees of their own character', () => {
    const viewerPc1 = { pcs: ['pc1'] };
    const objectiveFor = (steps: Step[], viewer = viewerPc1) =>
        playerCard(
            example,
            play(example, start('quiet-night'), ...steps),
            party,
            { kind: 'objective', id: 'get-inside' },
            viewer,
        );

    it('marks the character of the viewing player done, and nobody else', () => {
        const done = objectiveFor([result('wharf-door', 'success', { pc: 'pc1' })]);
        expect(done).toMatchObject({
            viewerDone: true,
            routes: [{ viewerDone: true }, { viewerDone: false }, { viewerDone: false }],
        });
        expect(objectiveFor([result('wharf-door', 'success', { pc: 'pc1' })], { pcs: ['pc2'] })).toMatchObject({
            viewerDone: false,
        });
    });

    it('is the same card, byte for byte, whatever another character has done', () => {
        const before = JSON.stringify(objectiveFor([]));
        const othersDone = JSON.stringify(
            objectiveFor([
                result('wharf-door', 'success', { pc: 'pc2' }),
                markPcDone({ objective: 'get-inside', pc: 'pc3' }),
                result('coal-chute', 'success', { pc: 'pc4' }),
            ]),
        );
        expect(othersDone).toBe(before);
    });
});

describe('the parts of a card that follow the run', () => {
    it('leaves the objective heading off a hidden objective', () => {
        const state = play(example, start('quiet-night'), (stamp) => objectiveHiddenEvent(stamp, 'get-inside', true));
        expect(playerCard(example, state, party, { kind: 'obstacle', id: 'wharf-door' }, everyone)).not.toHaveProperty(
            'heading',
        );
        expect(playerCard(example, state, party, { kind: 'objective', id: 'get-inside' }, everyone)).not.toHaveProperty(
            'heading',
        );
    });

    it('says who rolls on a complication, and when it was dealt with', () => {
        const triggered = play(example, start('quiet-night'), adjustAp('visible', 4));
        const resolved = play(
            example,
            start('quiet-night'),
            adjustAp('visible', 4),
            complicationResolved({ complication: 'curious-porter', degree: 'success', pc: 'pc1' }),
        );
        const porter = (state: ReturnType<typeof play>) =>
            playerCard(example, state, party, { kind: 'complication', id: 'curious-porter' }, everyone);
        expect(porter(triggered)).toMatchObject({ rollers: 'onePc', resolved: false });
        expect(porter(resolved)).toMatchObject({ resolved: true });
        expect(
            playerCard(example, triggered, party, { kind: 'complication', id: 'roll-call' }, everyone),
        ).toMatchObject({ rollers: 'groupScored' });
    });

    it('says when an opportunity that repeats until it succeeds has succeeded', () => {
        const listen = (steps: Step[]) =>
            playerCard(
                example,
                play(example, start('quiet-night'), ...steps),
                party,
                { kind: 'opportunity', id: 'listen-at-the-stair' },
                everyone,
            );
        expect(listen([opportunityResult({ opportunity: 'listen-at-the-stair', degree: 'failure' })])).toMatchObject({
            done: false,
        });
        expect(listen([opportunityResult({ opportunity: 'listen-at-the-stair', degree: 'success' })])).toMatchObject({
            done: true,
        });
    });

    it('drops a closed way through, but lists every option of the Preparation card', () => {
        const design = designOf({
            flags: [{ id: 'shut', label: 'Shut' }],
            obstacles: [
                {
                    id: 'gate',
                    name: 'Gate',
                    scope: 'group',
                    ip: 1,
                    options: [
                        optionInput('open'),
                        optionInput('shut-way', { closedWhen: { kind: 'flag', flag: 'shut' } }),
                    ],
                },
            ],
            objectives: [{ id: 'in', name: 'In', obstacles: ['gate'] }],
        });
        const state = reduce(design, party, logOf(start(), flagChange('shut', true)));
        const gate = playerCard(design, state, party, { kind: 'obstacle', id: 'gate' }, everyone);
        expect(gate?.kind === 'obstacle' && gate.ways.map(({ option }) => option)).toEqual(['open']);
        expect(cardDcs(design, state, { kind: 'obstacle', id: 'gate' }).map(({ option }) => option)).toEqual([
            'open',
            'shut-way',
        ]);
        const preparation = playerCard(example, play(example, endRound()), party, { kind: 'preparation' }, everyone);
        const options =
            preparation?.kind === 'preparation' ? preparation.activities.flatMap(({ options: o }) => o) : [];
        expect(options.length).toBe(
            example.preparation.activities.filter(({ hidden }) => !hidden).flatMap(({ options: o }) => o).length,
        );
    });

    it('takes the How Infiltration Works text from the design', () => {
        const design = designOf({ howItWorks: 'Sneak about.' });
        const state = reduce(design, party, logOf());
        expect(playerCard(design, state, party, { kind: 'howItWorks' }, everyone)).toEqual({
            kind: 'howItWorks',
            text: 'Sneak about.',
        });
    });
});

describe('the roll link of a way through, and the GM footer', () => {
    const design = designOf(journal.pages[0].system);
    const state = play(design, start('quiet-night'), adjustAp('visible', 7));
    const context = { runId: 'run1', label: 'Roll', sluggify: (text: string) => text.toLowerCase() };

    it('carries the DC the GM view shows, the roll option, and the secret trait of a secret activity', () => {
        const option = state.obstacles['wharf-door'].options['talk-past'];
        const link = wayLink(design, state, { element: 'wharf-door', option: 'talk-past' }, context);
        expect(link?.kind === 'check' && link.text).toContain(`dc:${option.dc.value}`);
        expect(link?.kind === 'check' && link.text).toContain('pf2e-infiltrator:run1:wharf-door:talk-past');
        const gossip = design.preparation.activities.find(({ id }) => id === 'gossip')!;
        const secret = wayLink(design, state, { element: 'gossip', option: gossip.options[0].id }, context);
        expect(secret?.kind === 'check' && secret.text).toContain('secret');
        expect(wayLink(design, state, { element: 'gone', option: 'x' }, context)).toBeUndefined();
    });

    it('lists every DC of a card for the GM', () => {
        expect(cardDcs(design, state, { kind: 'objective', id: 'get-inside' }).map(({ element }) => element)).toEqual([
            'wharf-door',
            'wharf-door',
            'roof-skylight',
            'roof-skylight',
            'roof-skylight',
            'coal-chute',
            'coal-chute',
            'coal-chute',
        ]);
        expect(cardDcs(design, state, { kind: 'howItWorks' })).toEqual([]);
    });
});

describe('the name players read for a card', () => {
    it('is the element name the design gives now, and nothing for a hidden objective or a card of the run', () => {
        const state = play(example, start('quiet-night'));
        expect(cardTitle(example, state, { kind: 'obstacle', id: 'wharf-door' })).toBe('The Wharf Door');
        expect(cardTitle(example, state, { kind: 'objective', id: 'get-inside' })).toBe('Get inside');
        expect(cardTitle(example, state, { kind: 'preparation' })).toBeUndefined();
        expect(cardTitle(example, state, { kind: 'obstacle', id: 'gone' })).toBeUndefined();
    });

    it('never names a hidden objective, whatever its name holds', () => {
        const secretName = {
            ...example,
            objectives: example.objectives.map((o) => ({ ...o, name: `${SECRET} name` })),
        };
        const hidden = play(secretName, start('quiet-night'), (stamp) =>
            objectiveHiddenEvent(stamp, 'get-inside', true),
        );
        expect(cardTitle(secretName, hidden, { kind: 'objective', id: 'get-inside' })).toBeUndefined();
        const shown = play(secretName, start('quiet-night'));
        expect(cardTitle(secretName, shown, { kind: 'objective', id: 'get-inside' })).toContain(SECRET);
    });
});
