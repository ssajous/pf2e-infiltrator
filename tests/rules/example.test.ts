import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MODULE_ID } from '../../src/constants';
import { checkDesign } from '../../src/rules/checker';
import { conditionParts } from '../../src/rules/conditions';
import { migrateDesign } from '../../src/rules/migrations';
import { rollsSecret } from '../../src/rules/secret';
import type { CheckOption } from '../../src/rules/schema/checks';
import type { Condition } from '../../src/rules/schema/conditions';
import { type Design, parseDesign } from '../../src/rules/schema/design';
import type { Effect } from '../../src/rules/schema/effects';

const journal = JSON.parse(readFileSync(new URL('../../examples/example-infiltration.json', import.meta.url), 'utf8'));

function exampleDesign(): Design {
    const parsed = parseDesign(migrateDesign(journal.pages[0].system));
    if (!parsed.ok) expect.fail(`the example design does not parse: ${JSON.stringify(parsed.errors)}`);
    return parsed.design;
}

const design = exampleDesign();
const byId = <Element extends { id: string }>(elements: Element[], id: string): Element => {
    const found = elements.find((element) => element.id === id);
    if (!found) expect.fail(`the example has no "${id}"`);
    return found;
};
const asks = (condition: Condition | undefined, kind: Condition['kind']) =>
    condition !== undefined && conditionParts(condition).some((part) => part.kind === kind);
const apChange = (effects: Effect[], pool: 'visible' | 'hidden' = 'visible') =>
    effects.reduce((sum, effect) => sum + (effect.kind === 'ap' && effect.pool === pool ? effect.amount : 0), 0);
const allOptions: CheckOption[] = [
    ...design.obstacles,
    ...design.complications,
    ...design.opportunities,
    ...design.preparation.activities,
].flatMap((element) => element.options);

describe('the example design file', () => {
    it('is shaped as a JournalEntry export with one design page', () => {
        expect(journal.name).toEqual(expect.any(String));
        expect(journal.pages).toHaveLength(1);
        expect(journal.pages[0]).toMatchObject({ name: expect.any(String), type: `${MODULE_ID}.design` });
    });

    it('parses, and the checker has nothing to say about it for a small or a large party', () => {
        expect(checkDesign(design)).toEqual([]);
        expect(checkDesign(design, { smallestParty: 4 })).toEqual([]);
        expect(checkDesign(design, { smallestParty: 6 })).toEqual([]);
    });
});

describe('the example design exercises', () => {
    it('a pick-one individual objective', () => {
        const objective = byId(design.objectives, 'get-inside');
        expect(objective.completion.kind).toBe('eachPcAnyOne');
        expect(objective.obstacles.length).toBeGreaterThan(1);
        for (const id of objective.obstacles) expect(byId(design.obstacles, id).scope).toBe('individual');
    });

    it('a pooled objective with a scaled IP target and a required obstacle', () => {
        const { completion, obstacles } = byId(design.objectives, 'reach-the-ledger');
        expect(completion).toEqual({
            kind: 'ipTarget',
            target: { base: 5, add: 1, beyond: 4 },
            required: ['strongroom-door'],
        });
        expect(obstacles).toContain('strongroom-door');
    });

    it('obstacles gated by a flag and by other obstacles', () => {
        expect(asks(byId(design.obstacles, 'counting-floor').requirements.condition, 'flag')).toBe(true);
        expect(asks(byId(design.obstacles, 'strongroom-door').requirements.condition, 'obstacleOvercome')).toBe(true);
    });

    it('a loud option that adds Awareness Points on each success', () => {
        const loud = byId(byId(design.obstacles, 'strongroom-door').options, 'force-the-hinges');
        expect(apChange(loud.onSuccess)).toBeGreaterThan(0);
    });

    it('a DC that drops after the first success on its obstacle', () => {
        const pick = byId(byId(design.obstacles, 'strongroom-door').options, 'pick-the-lock');
        expect(pick.dc).toEqual({ kind: 'level', adjustment: 'hard' });
        expect(pick.dcOverrides).toEqual([
            {
                when: { kind: 'successOnObstacle', obstacle: 'strongroom-door' },
                dc: { kind: 'level', adjustment: 'standard' },
            },
        ]);
    });

    it('an obstacle that a flag completes outright, with a jump to a named band', () => {
        expect(byId(design.obstacles, 'cellar-grate').autoComplete).toEqual({
            when: { kind: 'flag', flag: 'grate-blown', value: true },
            effects: [{ kind: 'jumpToBand', band: 'roused' }],
        });
    });

    it('an obstacle closed once a band is reached', () => {
        expect(byId(design.obstacles, 'night-clerks').closedWhen).toEqual({ kind: 'bandReached', band: 'roused' });
    });

    it('bands split into thresholds, with +1 and +2 DC increases for obstacles and complications', () => {
        const thresholds = design.awareness.bands.map((band) => band.thresholds.map(({ dcIncrease }) => dcIncrease));
        expect(thresholds).toEqual([[undefined], [undefined, 1], [undefined, 2]]);
        expect(design.awareness.dcIncreaseAppliesTo).toBe('obstaclesAndComplications');
    });

    it('complications that trigger the first time a threshold is reached', () => {
        const firstTime = design.complications.flatMap(({ triggers }) =>
            triggers.flatMap((trigger) => (trigger.kind === 'thresholdFirstReached' ? [trigger.threshold] : [])),
        );
        expect(firstTime).toEqual(['uneasy-1', 'uneasy-2', 'roused-1']);
    });

    it('the band floor and the one jump per encounter rule', () => {
        expect(design.awareness.floor).toBe('highestBandReached');
        expect(design.awareness.jump).toEqual({ offered: true, oncePerEncounter: true });
    });

    it('two timers started by a threshold', () => {
        expect(design.timers.map(({ startsWhen }) => startsWhen)).toEqual([
            { threshold: 'roused-1' },
            { threshold: 'roused-1' },
        ]);
    });

    it('a round clock that speeds up later', () => {
        expect(design.round).toBe('10 minutes');
        expect(design.clock).toEqual({ enabled: true, amount: 1, changes: [{ fromRound: 7, amount: 2 }] });
    });

    it('a group-scored complication', () => {
        expect(byId(design.complications, 'roll-call').rollers.kind).toBe('groupScored');
    });

    it('a complication with no check and one automatic result', () => {
        const { options, automaticResult } = byId(design.complications, 'lamps-relit');
        expect(options).toEqual([]);
        expect(automaticResult?.effects).not.toEqual([]);
    });

    it('a complication triggered by a round, by a critical failure on a named option, and one with IP', () => {
        expect(byId(design.complications, 'watch-patrol').triggers).toEqual([{ kind: 'round', round: 4 }]);
        const snapped = byId(design.complications, 'snapped-pick');
        expect(snapped.triggers).toEqual([
            { kind: 'criticalFailure', obstacle: 'strongroom-door', option: 'pick-the-lock' },
        ]);
        expect(snapped.ip).toBe(1);
    });

    it.each([
        ['hide-the-evidence', 'oncePerFight'],
        ['listen-at-the-stair', 'untilSuccess'],
        ['last-gasp-distraction', 'once'],
    ] as const)('the opportunity %s, available %s, that reduces Awareness Points', (id, availability) => {
        const opportunity = byId(design.opportunities, id);
        expect(opportunity.availability).toBe(availability);
        expect(apChange(opportunity.results.success?.effects ?? [])).toBeLessThan(0);
    });

    it('an opportunity only open at 0 Edge Points, and one whose success opens a gate', () => {
        expect(byId(design.opportunities, 'last-gasp-distraction').requirements.condition).toEqual({
            kind: 'unspentEdgePoints',
            equals: 0,
        });
        expect(byId(design.opportunities, 'listen-at-the-stair').results.success?.effects).toContainEqual({
            kind: 'setFlag',
            flag: 'password-known',
            value: true,
        });
    });

    it('a fight reason that opportunities can key on', () => {
        expect(design.awareness.reasons.filter(({ fight }) => fight)).toHaveLength(1);
    });

    it('a library with good, restricted, dud, cursed and leaky Edge Points', () => {
        expect(design.edgeLibrary.map(({ kind }) => kind).sort()).toEqual(['cursed', 'dud', 'good', 'good', 'leaky']);
        expect(design.edgeLibrary.filter(({ restriction }) => restriction)).toHaveLength(1);
        const leaky = design.edgeLibrary.find(({ kind }) => kind === 'leaky');
        expect(leaky).toMatchObject({ hiddenAp: { amount: 1, when: 'spent' } });
    });

    // The six preparation activities of GM Core pg. 196 to 199 (https://2e.aonprd.com/Rules.aspx?ID=3071), by their
    // ids in the pf2e system's actionspf2e compendium, looked up with the pf2e-compendium MCP.
    it('the six GM Core preparation activities, linked by compendium UUID', () => {
        const uuids = Object.fromEntries(design.preparation.activities.map(({ id, uuid }) => [id, uuid]));
        expect(uuids).toEqual({
            'gain-contact': 'Compendium.pf2e.actionspf2e.Item.MLchOIG6uLvzK3r0',
            'bribe-contact': 'Compendium.pf2e.actionspf2e.Item.IGPbMkKjnlFW1w1a',
            'forge-documents': 'Compendium.pf2e.actionspf2e.Item.7dq6bpYvLArJ5odx',
            gossip: 'Compendium.pf2e.actionspf2e.Item.BCp3tn2HATUOUEdQ',
            'scout-location': 'Compendium.pf2e.actionspf2e.Item.EcDcowQ8vS6cEfXd',
            'secure-disguises': 'Compendium.pf2e.actionspf2e.Item.iEYZ5PAim5Cvbila',
        });
    });

    it('a secret activity, a result faked as another degree, and hidden Awareness Points from a result', () => {
        const bribe = byId(design.preparation.activities, 'bribe-contact');
        expect(bribe.traits).toContain('secret');
        expect(bribe.options.every((option) => rollsSecret(option, bribe))).toBe(true);
        expect(bribe.options.map(({ secret }) => secret)).toEqual([false, false]);
        expect(bribe.results.failure?.fakeAs).toBe('success');
        expect(apChange(bribe.results.failure?.effects ?? [], 'hidden')).toBeGreaterThan(0);
        expect(asks(bribe.requirements.condition, 'activitySucceeded')).toBe(true);
    });

    it('Edge Points granted from the library and written in place', () => {
        const grants = design.preparation.activities
            .flatMap(({ results }) => Object.values(results))
            .flatMap(({ effects }) => effects)
            .flatMap((effect) => (effect.kind === 'grantEdgePoint' ? [typeof effect.edgePoint] : []));
        expect(grants).toEqual(expect.arrayContaining(['string', 'object']));
    });

    it('preparation limits and an extra day with a cost', () => {
        expect(design.preparation.limits).toEqual({ perPc: 1, perParty: 5 });
        expect(design.preparation.extraDays).toHaveLength(1);
        expect(apChange(design.preparation.extraDays[0].effects, 'hidden')).toBeGreaterThan(0);
    });

    it('two start options with different starting AP, one setting a flag that locks an obstacle', () => {
        const [quiet, onEdge] = design.startOptions;
        expect(quiet.ap).not.toBe(onEdge.ap);
        expect(onEdge.setFlags).toEqual([{ flag: 'house-warned', value: true }]);
        expect(byId(design.obstacles, 'wharf-door').requirements.condition).toEqual({
            kind: 'flag',
            flag: 'house-warned',
            value: false,
        });
    });

    it('every kind of effect', () => {
        const kinds = JSON.stringify(design).match(/"kind":"[A-Za-z]+"/g) ?? [];
        expect(kinds).toEqual(
            expect.arrayContaining(
                [
                    'ap',
                    'jumpToNextBand',
                    'jumpToBand',
                    'ip',
                    'grantEdgePoint',
                    'startTimer',
                    'triggerComplication',
                    'setFlag',
                    'bonusNote',
                    'encounterNote',
                ].map((kind) => `"kind":"${kind}"`),
            ),
        );
    });

    it('every kind of roll', () => {
        expect(new Set(allOptions.map(({ roll }) => roll.kind))).toEqual(
            new Set(['skill', 'perception', 'save', 'lore', 'flat', 'action', 'strike']),
        );
    });
});
