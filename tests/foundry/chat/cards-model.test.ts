import { describe, expect, it } from 'vitest';
import { type ChatCard, chatCardsFor, complicationShownCard } from '../../../src/foundry/chat/cards-model';
import { reduce } from '../../../src/rules/reducer';
import type { Design } from '../../../src/rules/schema/design';
import {
    type Step,
    adjustAp,
    edgePointGrant,
    edgePointReveal,
    edgePointSpend,
    opportunityResult,
    endRound,
    logOf,
    markObjectiveComplete,
    partyOf,
    preparationResult,
    start,
    undo,
} from '../../rules/reducer/helpers';
import { example } from '../../ui/gm-view/helpers';

const party = partyOf(4, 5);

/** The cards the last step posts, after the steps before it. */
function cardsOf(steps: Step[], design: Design = example): ChatCard[] {
    const before = reduce(design, party, logOf(...steps.slice(0, -1)));
    const after = reduce(design, party, logOf(...steps));
    return chatCardsFor({ design, before, after, entry: after.log.at(-1)! });
}

const publicCards = (cards: ChatCard[]) => cards.filter(({ audience }) => audience === 'public');

/** Every GM-only text of the design, which no public card may carry. */
function gmTexts(design: Design): string[] {
    const texts: string[] = [];
    const walk = (node: unknown): void => {
        if (Array.isArray(node)) node.forEach(walk);
        else if (node && typeof node === 'object') {
            for (const [key, value] of Object.entries(node)) {
                if ((key === 'gmText' || key === 'gmTruth' || key === 'payoff') && typeof value === 'string' && value) {
                    texts.push(value);
                }
                walk(value);
            }
        }
    };
    walk(design);
    return texts;
}

const library = (id: string) => {
    const { id: libraryId, ...edgePoint } = example.edgeLibrary.find((entry) => entry.id === id)!;
    return edgePoint;
};

describe('chatCardsFor', () => {
    it('announces a new band to everyone with its player text, and its details to the GM', () => {
        const cards = cardsOf([start('quiet-night'), adjustAp('hidden', 4)]);
        expect(cards).toEqual([
            {
                audience: 'public',
                kind: 'bandChanged',
                data: { band: 'Uneasy' },
                text: example.awareness.bands[1].playerText,
            },
            {
                audience: 'gm',
                kind: 'bandChanged',
                data: { band: 'Uneasy', total: 4, hidden: 4, dcIncrease: 0 },
                text: example.awareness.bands[1].gmText,
            },
        ]);
    });

    it('tells only the GM of a threshold crossed inside a band', () => {
        const cards = cardsOf([start('quiet-night'), adjustAp('visible', 4), adjustAp('visible', 3)]);
        expect(cards).toEqual([
            {
                audience: 'gm',
                kind: 'thresholdCrossed',
                data: { band: 'Uneasy', from: 7, dcIncrease: 1 },
                text: 'Lamps are relit on every floor.',
            },
        ]);
    });

    it('tells the GM of a threshold a band change lands past, and of none when AP falls back', () => {
        const pastFirst = cardsOf([start('quiet-night'), adjustAp('visible', 8)]);
        expect(pastFirst.filter(({ kind }) => kind === 'thresholdCrossed')).toEqual([
            {
                audience: 'gm',
                kind: 'thresholdCrossed',
                data: { band: 'Uneasy', from: 7, dcIncrease: 1 },
                text: 'Lamps are relit on every floor.',
            },
        ]);
        const onFirst = cardsOf([start('quiet-night'), adjustAp('visible', 4)]);
        expect(onFirst.map(({ kind }) => kind)).not.toContain('thresholdCrossed');
        const fallsBack = cardsOf([start('quiet-night'), adjustAp('visible', 8), adjustAp('visible', -2)]);
        expect(fallsBack.map(({ kind }) => kind)).not.toContain('thresholdCrossed');
    });

    it('announces the round that begins, and a timer with player text starting by that text alone', () => {
        const roused = cardsOf([start('quiet-night'), adjustAp('visible', 10)]);
        const sergeant = example.timers.find(({ name }) => name === 'The Watch Sergeant Arrives')!;
        expect(publicCards(roused).map(({ kind, data, text }) => [kind, data, text])).toEqual([
            ['bandChanged', { band: 'Roused' }, expect.any(String)],
            ['timerStarted', {}, sergeant.playerText],
        ]);
        expect(
            roused.filter(({ kind }) => kind === 'timerStarted').map(({ audience, data }) => [audience, data.timer]),
        ).toEqual([
            ['public', undefined],
            ['gm', 'The Watch Sergeant Arrives'],
            ['gm', 'The Ledger Is Moved'],
        ]);
        expect(publicCards(cardsOf([start('quiet-night'), endRound()]))).toEqual([
            // With the length of a round in the fiction, which the design gives players as well as the GM.
            {
                audience: 'public',
                kind: 'roundEnded',
                data: { round: 2, length: '10 minutes' },
                text: '',
                heading: 'publicWithLength',
            },
        ]);
    });

    it('announces a timer with player text firing', () => {
        const steps = [start('quiet-night'), adjustAp('visible', 10), endRound(), endRound(), endRound()];
        expect(publicCards(cardsOf(steps)).map(({ kind }) => kind)).toContain('timerFired');
    });

    it('announces failure and success with their player text, once', () => {
        const failed = cardsOf([start('quiet-night'), adjustAp('visible', 16)]);
        expect(publicCards(failed).find(({ kind }) => kind === 'failed')).toEqual({
            audience: 'public',
            kind: 'failed',
            data: {},
            text: example.awareness.failure.playerText,
        });
        expect(
            cardsOf([start('quiet-night'), adjustAp('visible', 16), adjustAp('visible', 1)]).map(({ kind }) => kind),
        ).not.toContain('failed');
        const succeeded = cardsOf([
            start('quiet-night'),
            markObjectiveComplete('get-inside'),
            markObjectiveComplete('reach-the-ledger'),
        ]);
        expect(publicCards(succeeded)).toEqual([
            { audience: 'public', kind: 'succeeded', data: {}, text: example.success.playerText },
        ]);
    });

    it('posts no public card for failure or success the design gives no player text', () => {
        const quiet = { ...example, success: { gmText: 'GM only', playerText: '' } };
        const cards = cardsOf(
            [start('quiet-night'), markObjectiveComplete('get-inside'), markObjectiveComplete('reach-the-ledger')],
            quiet,
        );
        expect(cards).toEqual([{ audience: 'gm', kind: 'succeeded', data: {}, text: 'GM only' }]);
    });

    it('posts nothing for an undone event', () => {
        const before = reduce(example, party, logOf(start('quiet-night')));
        const after = reduce(example, party, undo(logOf(start('quiet-night'), adjustAp('visible', 4)), 'e2'));
        expect(chatCardsFor({ design: example, before, after, entry: after.log.at(-1)! })).toEqual([]);
    });

    it('never puts a timer name, GM text, hidden or total AP, a DC or a threshold on a public card', () => {
        const runs: Step[][] = [
            [start('quiet-night'), adjustAp('visible', 10), endRound(), endRound(), endRound()],
            [
                start('quiet-night'),
                edgePointGrant(library('false-floor-plan'), 'false-floor-plan'),
                edgePointSpend('e2'),
            ],
            [preparationResult({ activity: 'bribe-contact', degree: 'failure', pc: 'pc1' })],
            [start('quiet-night'), adjustAp('hidden', 4)],
            [start('quiet-night'), adjustAp('visible', 4), adjustAp('visible', 3)],
            [start('quiet-night'), adjustAp('visible', 10)],
            [start('quiet-night'), adjustAp('visible', 13), endRound(), endRound(), endRound()],
            [start('quiet-night'), adjustAp('visible', 16)],
            [start('quiet-night'), markObjectiveComplete('get-inside'), markObjectiveComplete('reach-the-ledger')],
        ];
        const secrets = gmTexts(example);
        const timerNames = example.timers.map(({ name }) => name);
        // The length of a round in the fiction is no secret: the design writes it for the table.
        const publicFields = new Set(['band', 'round', 'length', 'edgePoint', 'activity', 'degree']);
        const kinds = new Set<string>();
        for (const steps of runs) {
            for (const { kind, data, text } of publicCards(cardsOf(steps))) {
                kinds.add(kind);
                expect(Object.keys(data).filter((key) => !publicFields.has(key))).toEqual([]);
                expect(secrets).not.toContain(text);
                expect(timerNames.some((name) => JSON.stringify(data).includes(name))).toBe(false);
            }
        }
        expect([...kinds].sort()).toEqual(
            [
                'bandChanged',
                'edgePointSpent',
                'failed',
                'preparationResult',
                'roundEnded',
                'succeeded',
                'timerFired',
                'timerStarted',
            ].sort(),
        );
    });
});

describe('chat cards for Edge Points and preparation', () => {
    it('announces a spent Edge Point by what players see, and tells the GM its kind and truth', () => {
        const cards = cardsOf([
            start('quiet-night'),
            edgePointGrant(library('false-floor-plan'), 'false-floor-plan'),
            edgePointSpend('e2'),
        ]);
        expect(cards).toEqual([
            {
                audience: 'public',
                kind: 'edgePointSpent',
                data: { edgePoint: 'A Floor Plan of the House' },
                text: 'A sketch of every door and stair.',
            },
            {
                audience: 'gm',
                kind: 'edgePointSpent',
                data: { edgePoint: 'A Floor Plan of the House', kind: 'cursed' },
                text: 'The plan shows a door that was bricked up years ago.',
            },
        ]);
    });

    it('announces a faked preparation result by the degree shown, and tells only the GM the truth', () => {
        const cards = cardsOf([preparationResult({ activity: 'bribe-contact', degree: 'failure', pc: 'pc1' })]);
        const shown = cards.find(({ audience }) => audience === 'public');
        expect(shown).toMatchObject({
            kind: 'preparationResult',
            data: { activity: 'Bribe Contact', degree: 'success' },
        });
        expect(JSON.stringify(shown)).not.toContain('failure');
        expect(cards.find(({ audience }) => audience === 'gm')).toMatchObject({
            data: { degree: 'failure', shown: 'success' },
        });
    });
    it("gives the GM the success result's text for a critical success with no result of its own", () => {
        const cards = cardsOf([preparationResult({ activity: 'gain-contact', degree: 'criticalSuccess', pc: 'pc1' })]);
        expect(cards.find(({ audience }) => audience === 'gm')).toMatchObject({
            data: { degree: 'criticalSuccess' },
            text: 'A scullery hand agrees to help.',
        });
    });
});

describe("the order of an event's cards", () => {
    it('posts a spent Edge Point before the band change its leak sets off', () => {
        const cards = cardsOf([
            start('quiet-night'),
            adjustAp('hidden', 3),
            edgePointGrant(library('chatty-contact'), 'chatty-contact'),
            edgePointSpend('e3'),
        ]);
        expect(publicCards(cards).map(({ kind }) => kind)).toEqual(['edgePointSpent', 'bandChanged']);
    });
});

describe('band cards from a correction, and a band entered at its first threshold', () => {
    it('tells only the GMs of a band the GM lowered by hand, and everyone of one raised by hand', () => {
        const down = cardsOf([start('quiet-night'), adjustAp('visible', 4), adjustAp('visible', -1)]);
        expect(down.filter(({ kind }) => kind === 'bandChanged').map(({ audience }) => audience)).toEqual(['gm']);
        const up = cardsOf([
            start('quiet-night'),
            adjustAp('visible', 4),
            adjustAp('visible', -1),
            adjustAp('visible', 1),
        ]);
        expect(up.filter(({ kind }) => kind === 'bandChanged').map(({ audience }) => audience)).toEqual([
            'public',
            'gm',
        ]);
    });

    it('tells everyone of a band lowered by an effect: only a lowering by hand is a correction', () => {
        // Without the band floor, an opportunity's AP reduction can take the run back down a band.
        const noFloor = { ...example, awareness: { ...example.awareness, floor: 'none' as const } };
        const lowered = cardsOf(
            [
                start('quiet-night'),
                adjustAp('visible', 4),
                opportunityResult({ opportunity: 'hide-the-evidence', degree: 'success', pc: 'pc1' }),
            ],
            noFloor,
        );
        expect(lowered.filter(({ kind }) => kind === 'bandChanged').map(({ audience }) => audience)).toEqual([
            'public',
            'gm',
        ]);
    });

    it('posts no threshold card for the first threshold of a band just entered', () => {
        const roused = cardsOf([start('quiet-night'), adjustAp('visible', 10)]);
        expect(roused.map(({ kind }) => kind)).not.toContain('thresholdCrossed');
    });
});

describe('cards worded for what really happened', () => {
    it('gives a real preparation result the plain heading and a faked one the truth line', () => {
        const real = cardsOf([preparationResult({ activity: 'gossip', degree: 'success', pc: 'pc1' })]);
        expect(real.find(({ audience }) => audience === 'gm')?.heading).toBeUndefined();
        const faked = cardsOf([preparationResult({ activity: 'bribe-contact', degree: 'failure', pc: 'pc1' })]);
        expect(faked.find(({ audience }) => audience === 'gm')?.heading).toBe('gmFaked');
    });

    it('posts nothing for an event the run declined', () => {
        const before = reduce(example, party, logOf(start('quiet-night')));
        const after = reduce(example, party, logOf(start('quiet-night'), start('quiet-night')));
        expect(after.log.at(-1)?.declined).toBe(true);
        expect(chatCardsFor({ design: example, before, after, entry: after.log.at(-1)! })).toEqual([]);
    });

    it('tells the GM the DC increase in force when the band changes', () => {
        const roused = cardsOf([start('quiet-night'), adjustAp('visible', 10)]);
        expect(roused.find(({ kind, audience }) => kind === 'bandChanged' && audience === 'gm')?.data).toHaveProperty(
            'dcIncrease',
        );
    });
});

describe('the card that announces a complication shown to players', () => {
    it('tells everyone its name and player text, or whispers it to the chosen players', () => {
        const porter = example.complications.find(({ id }) => id === 'curious-porter')!;
        expect(complicationShownCard(example, 'curious-porter', 'everyone')).toEqual([
            {
                audience: 'public',
                kind: 'complicationShown',
                data: { complication: porter.name },
                text: porter.playerText,
            },
        ]);
        expect(complicationShownCard(example, 'curious-porter', ['user1'])[0].whisper).toEqual(['user1']);
        expect(complicationShownCard(example, 'gone', 'everyone')).toEqual([]);
        expect(JSON.stringify(complicationShownCard(example, 'curious-porter', 'everyone'))).not.toContain(
            porter.gmText,
        );
    });
});

describe('the card that tells players what an Edge Point really is', () => {
    it('goes to everyone, or only to the players of its holder, with what the projection gives them', () => {
        const grant = edgePointGrant(library('false-floor-plan'), 'false-floor-plan', 'pc2');
        const everyone = cardsOf([start('quiet-night'), grant, edgePointReveal('e2', 'everyone')]);
        expect(everyone).toEqual([
            {
                audience: 'public',
                kind: 'edgePointRevealed',
                data: { edgePoint: 'A Floor Plan of the House', kind: 'cursed' },
                text: 'The plan shows a door that was bricked up years ago.',
            },
        ]);
        const holder = cardsOf([start('quiet-night'), grant, edgePointReveal('e2', 'holder')]);
        expect(holder).toMatchObject([{ kind: 'edgePointRevealed', whisperPcs: ['pc2'] }]);
        const noHolder = cardsOf([
            start('quiet-night'),
            edgePointGrant(library('false-floor-plan'), 'false-floor-plan'),
            edgePointReveal('e2', 'holder'),
        ]);
        expect(noHolder[0]).not.toHaveProperty('whisperPcs');
    });
});

describe('band cards while the run prepares', () => {
    // A design with preparation opens in the preparation phase; the start of the infiltration ends it.
    it('tells only the GMs of a band reached during preparation, and everyone of it when the infiltration begins', () => {
        const during = cardsOf([adjustAp('hidden', 4)]);
        expect(during.filter(({ kind }) => kind === 'bandChanged').map(({ audience }) => audience)).toEqual(['gm']);
        const begins = cardsOf([adjustAp('hidden', 4), start('quiet-night')]);
        expect(begins.filter(({ kind }) => kind === 'bandChanged').map(({ audience }) => audience)).toEqual(['public']);
        // Beginning in the first band tells players nothing new.
        const calm = cardsOf([start('quiet-night')]);
        expect(calm.filter(({ kind }) => kind === 'bandChanged')).toEqual([]);
    });
});
