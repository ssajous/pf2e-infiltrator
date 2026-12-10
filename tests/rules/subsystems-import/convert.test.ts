import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkDesign } from '../../../src/rules/checker';
import { type Design, parseDesign } from '../../../src/rules/schema/design';
import {
    type ConversionNote,
    type ConvertedInfiltration,
    convertSubsystemsExport,
} from '../../../src/rules/subsystems-import';

const EVENT = 'Qm4tLb8sNe2rVx7k';
const fixture = () =>
    JSON.parse(readFileSync(new URL('../fixtures/pf2e-subsystems-export.json', import.meta.url), 'utf8'));
type Export = ReturnType<typeof fixture>;

/** The fixture with one change made to its event. */
function variant(change: (event: Export) => void): Export {
    const file = fixture();
    change(file.infiltration[EVENT]);
    return file;
}

function convertOne(raw: unknown = fixture()): ConvertedInfiltration {
    const result = convertSubsystemsExport(raw);
    if (!result.ok) expect.fail(`the export does not convert: ${JSON.stringify(result.errors)}`);
    expect(result.infiltrations).toHaveLength(1);
    return result.infiltrations[0];
}

const converted = convertOne();
const { design, notes } = converted;
const byId = <Element extends { id: string }>(elements: Element[], id: string): Element => {
    const found = elements.find((element) => element.id === id);
    if (!found) expect.fail(`the design has no "${id}"`);
    return found;
};
const notesOf = (list: ConversionNote[], code: ConversionNote['code']) => list.filter((entry) => entry.code === code);

describe('convertSubsystemsExport of the fixture', () => {
    it('gives a design that parses and that the checker has nothing to say about', () => {
        expect(parseDesign(design).ok).toBe(true);
        expect(checkDesign(design)).toEqual([]);
        expect(checkDesign(design, { smallestParty: 4 })).toEqual([]);
    });

    it('names the event it came from', () => {
        expect(converted).toMatchObject({ sourceId: EVENT, name: 'The Gilded Lantern Exchange' });
    });

    it('keeps the source ids as design ids', () => {
        expect(design.objectives.map(({ id }) => id)).toEqual(['R7kQ2mVn8xLp4sTa', 'Wc5nK8rTq3Yb6mZd']);
        expect(design.obstacles.map(({ id }) => id)).toEqual([
            'Hn3vB8qLz2Wk5rTy',
            'Pd6wC1xMj9Ue4hGs',
            'Fx2hJ7tNw4Lc9pVb',
            'Gt8kM2vRb5Xn1qWe',
        ]);
        expect(design.complications.map(({ id }) => id)).toEqual([
            'Ks4pW9nBz7Lm2cXv',
            'Bq7xT3mHn6Rw9kLd',
            'Vy1cN5sPq8Zf3tGm',
        ]);
        expect(design.opportunities.map(({ id }) => id)).toEqual(['Mn9rD4wXk2Hv7bQs']);
        expect(design.preparation.activities.map(({ id }) => id)).toEqual(['gainContact', 'bribeContact']);
        expect(notesOf(notes, 'idChanged')).toEqual([
            { code: 'idChanged', elementId: 'Pd6wC1xMj9Ue4hGs', data: { from: '1', to: '2-1' } },
        ]);
    });
});

describe('convertSubsystemsExport of the Awareness track', () => {
    const { awareness } = design;

    it('makes the highest breakpoint the failure threshold, with its text, and notes it', () => {
        expect(awareness.failAt).toBe(18);
        expect(awareness.failure.gmText).toBe('<p>The exchange bars its doors and sends for the watch.</p>');
        expect(notesOf(notes, 'failAtFromHighestBreakpoint')).toEqual([
            { code: 'failAtFromHighestBreakpoint', data: { breakpoint: '4', failAt: 18, dcIncrease: null } },
        ]);
    });

    it('gives each other breakpoint a band of one threshold, in rising order, and a band from 0 below them', () => {
        expect(awareness.bands.map(({ id, name, thresholds }) => ({ id, name, thresholds }))).toEqual([
            { id: 'start', name: '0', thresholds: [{ id: 'start-threshold', from: 0, gmText: '' }] },
            { id: '1', name: '5', thresholds: [{ id: '1-threshold', from: 5, gmText: '', dcIncrease: 1 }] },
            {
                id: 'Xb2kd9Pq4Lm7Ws1z',
                name: '9',
                thresholds: [{ id: 'Xb2kd9Pq4Lm7Ws1z-threshold', from: 9, gmText: '' }],
            },
            { id: '3', name: '14', thresholds: [{ id: '3-threshold', from: 14, gmText: '', dcIncrease: 2 }] },
            // The module applies the largest increase among the breakpoints reached, so 1 after 2 stays 2.
            { id: '5', name: '16', thresholds: [{ id: '5-threshold', from: 16, gmText: '', dcIncrease: 2 }] },
        ]);
        expect(byId(awareness.bands, '3').gmText).toBe('<p>Guards walk the counting floor.</p>');
        expect(awareness.dcIncreaseAppliesTo).toBe('obstacles');
        expect(notesOf(notes, 'startBandAdded')).toEqual([
            { code: 'startBandAdded', elementId: 'start', data: { band: 'start' } },
        ]);
        expect(notesOf(notes, 'bandsNamedByAp')).toEqual([
            { code: 'bandsNamedByAp', data: { bands: ['start', '1', 'Xb2kd9Pq4Lm7Ws1z', '3', '5'] } },
        ]);
    });

    it('records the DC increase of the breakpoint that became failAt', () => {
        const { notes: withIncrease } = convertOne(
            variant((event) => {
                event.awarenessPoints.breakpoints['4'].dcIncrease = 3;
            }),
        );
        expect(notesOf(withIncrease, 'failAtFromHighestBreakpoint')[0].data).toEqual({
            breakpoint: '4',
            failAt: 18,
            dcIncrease: 3,
        });
    });

    it('keeps breakpoint text for the GM only, and notes the bands whose text the source could show players', () => {
        expect(awareness.bands.every(({ playerText }) => playerText === '')).toBe(true);
        expect(notesOf(notes, 'breakpointTextGmOnly')).toEqual([
            { code: 'breakpointTextGmOnly', data: { bands: ['1', 'Xb2kd9Pq4Lm7Ws1z', '3', '5'] } },
        ]);
    });

    it('keeps a translation key of the source module as it is, and notes it', () => {
        expect(byId(awareness.bands, '1').gmText).toBe('PF2ESubsystems.Infiltration.Awareness.DefaultBreakpoint5');
        expect(notesOf(notes, 'translationKey')).toEqual([
            {
                code: 'translationKey',
                elementId: '1',
                data: { key: 'PF2ESubsystems.Infiltration.Awareness.DefaultBreakpoint5' },
            },
        ]);
    });

    it('adds no start band when a breakpoint sits at 0', () => {
        const { design: atZero } = convertOne(
            variant((event) => {
                event.awarenessPoints.breakpoints['1'].breakpoint = 0;
            }),
        );
        expect(atZero.awareness.bands.map(({ id }) => id)).toEqual(['1', 'Xb2kd9Pq4Lm7Ws1z', '3', '5']);
    });

    it('without breakpoints, fails at twice the IP of every obstacle, the core rule, with only a band from 0', () => {
        const { design: bare, notes: bareNotes } = convertOne(
            variant((event) => {
                event.awarenessPoints.breakpoints = {};
            }),
        );
        // 1 + 1 + 3 + 4 IP: an individual obstacle counts once, as the module totals it.
        expect(bare.awareness.failAt).toBe(18);
        expect(notesOf(bareNotes, 'failAtFromIp')).toEqual([{ code: 'failAtFromIp', data: { failAt: 18, ip: 9 } }]);
        expect(bare.awareness.bands.map(({ id }) => id)).toEqual(['start']);
    });

    it('counts an obstacle without IP at the source default of 2, for the obstacle and for failAt alike', () => {
        const { design: bare, notes: bareNotes } = convertOne(
            variant((event) => {
                event.awarenessPoints.breakpoints = {};
                delete event.objectives.Wc5nK8rTq3Yb6mZd.obstacles.Gt8kM2vRb5Xn1qWe.infiltrationPoints.max;
            }),
        );
        expect(byId(bare.obstacles, 'Gt8kM2vRb5Xn1qWe').ip).toBe(2);
        expect(notesOf(bareNotes, 'failAtFromIp')[0].data).toEqual({ failAt: 14, ip: 7 });
    });
});

describe('convertSubsystemsExport of objectives and obstacles', () => {
    it('keeps the objectives in the module order, hidden as they were, completing when all obstacles are overcome', () => {
        expect(design.objectives).toEqual([
            expect.objectContaining({
                id: 'R7kQ2mVn8xLp4sTa',
                name: 'Into the Exchange',
                hidden: false,
                obstacles: ['Hn3vB8qLz2Wk5rTy', 'Pd6wC1xMj9Ue4hGs'],
                completion: { kind: 'allObstacles' },
            }),
            expect.objectContaining({
                id: 'Wc5nK8rTq3Yb6mZd',
                name: 'Open the Vault',
                hidden: true,
                obstacles: ['Fx2hJ7tNw4Lc9pVb', 'Gt8kM2vRb5Xn1qWe'],
                completion: { kind: 'allObstacles' },
            }),
        ]);
        expect(notesOf(notes, 'objectivesCompleteWhenAllOvercome')).toEqual([
            {
                code: 'objectivesCompleteWhenAllOvercome',
                data: { objectives: ['R7kQ2mVn8xLp4sTa', 'Wc5nK8rTq3Yb6mZd'] },
            },
        ]);
    });

    it('notes an obstacle the GM had hidden from players, which the design shows when its card is shown', () => {
        expect(notesOf(notes, 'obstacleHidden')).toEqual([
            { code: 'obstacleHidden', elementId: 'Pd6wC1xMj9Ue4hGs', data: {} },
        ]);
    });

    it('notes the label of a check, which the design has no field for', () => {
        expect(notesOf(notes, 'labelNotCarried')).toEqual([
            {
                code: 'labelNotCarried',
                elementId: 'Hn3vB8qLz2Wk5rTy',
                data: { option: '1', label: 'Talk past the porter' },
            },
        ]);
    });

    it('notes that level-based DCs follow the party level, where the module took the highest PC level', () => {
        expect(notesOf(notes, 'levelDcFromPartyLevel')).toEqual([{ code: 'levelDcFromPartyLevel', data: {} }]);
    });

    it('keeps an individual obstacle individual, its IP, art and text', () => {
        expect(byId(design.obstacles, 'Hn3vB8qLz2Wk5rTy')).toMatchObject({
            name: 'Service Door',
            scope: 'individual',
            ip: 1,
            art: 'icons/environment/settlement/door-wooden.webp',
            gmText: "<p>The porters' door behind the stables.</p>",
            playerText: '',
        });
        expect(byId(design.obstacles, 'Gt8kM2vRb5Xn1qWe')).toMatchObject({ scope: 'group', ip: 4 });
    });

    it('turns each skill of each group of checks into an option, with a level-based or fixed DC', () => {
        const options = (id: string) =>
            byId(design.obstacles, id).options.map(({ id: option, roll, dc }) => ({ option, roll, dc }));
        expect(options('Hn3vB8qLz2Wk5rTy')).toEqual([
            { option: '1', roll: { kind: 'skill', skill: 'deception' }, dc: { kind: 'level', adjustment: 'standard' } },
            { option: '2', roll: { kind: 'skill', skill: 'stealth' }, dc: { kind: 'level', adjustment: 'standard' } },
        ]);
        // A second group reuses skill id 1, so its option takes the group's id in front.
        expect(options('Pd6wC1xMj9Ue4hGs')).toEqual([
            { option: '1', roll: { kind: 'skill', skill: 'athletics' }, dc: { kind: 'level', adjustment: 'standard' } },
            { option: '2-1', roll: { kind: 'skill', skill: 'acrobatics' }, dc: { kind: 'level', adjustment: 'hard' } },
        ]);
        // The adjustment is added to a fixed DC too: 20 + 2 for hard.
        expect(options('Gt8kM2vRb5Xn1qWe')).toEqual([
            { option: '1', roll: { kind: 'skill', skill: 'thievery' }, dc: { kind: 'fixed', value: 22 } },
            { option: '2', roll: { kind: 'perception' }, dc: { kind: 'level', adjustment: 'hard' } },
        ]);
    });

    it('turns an action into an action roll and a Lore slug into a Lore name, and notes the lost statistic', () => {
        const [diplomacy, diversion, lore] = byId(design.obstacles, 'Fx2hJ7tNw4Lc9pVb').options;
        expect(diplomacy.roll).toEqual({ kind: 'skill', skill: 'diplomacy' });
        expect(diversion.roll).toEqual({ kind: 'action', action: 'create-a-diversion', variant: 'distracting-words' });
        expect(lore).toMatchObject({ roll: { kind: 'lore', name: 'Banking Lore' }, dc: { kind: 'fixed', value: 17 } });
        expect(notesOf(notes, 'actionStatisticDropped')).toEqual([
            {
                code: 'actionStatisticDropped',
                elementId: 'Fx2hJ7tNw4Lc9pVb',
                data: { option: '2', statistic: 'deception' },
            },
        ]);
    });

    it('takes the easiest DC adjustment where the GM picked one at the table, and notes the choice', () => {
        expect(byId(design.obstacles, 'Fx2hJ7tNw4Lc9pVb').options[0].dc).toEqual({
            kind: 'level',
            adjustment: 'standard',
        });
        expect(
            notesOf(notes, 'dcAdjustmentChosen').filter(({ elementId }) => elementId === 'Fx2hJ7tNw4Lc9pVb'),
        ).toEqual(
            ['1', '2', '3'].map((option) => ({
                code: 'dcAdjustmentChosen',
                elementId: 'Fx2hJ7tNw4Lc9pVb',
                data: { option, chosen: 'standard', choices: ['hard', 'standard', 'veryHard'] },
            })),
        );
    });

    it('leaves out a check with nothing to roll or a statistic the design does not know, and notes each', () => {
        expect(notesOf(notes, 'unknownStatistic')).toEqual([
            {
                code: 'unknownStatistic',
                elementId: 'Gt8kM2vRb5Xn1qWe',
                data: { check: '1', skill: '3', statistic: 'computers' },
            },
        ]);
        expect(notesOf(notes, 'checkWithoutStatistic')).toEqual([
            { code: 'checkWithoutStatistic', elementId: 'Gt8kM2vRb5Xn1qWe', data: { check: '1', skill: '4' } },
        ]);
    });

    it('keeps the description of a group of checks in the GM text', () => {
        expect(byId(design.obstacles, 'Fx2hJ7tNw4Lc9pVb').gmText).toBe(
            "<p>Two clerks tally the day's coin.</p><p>Keep the clerks busy.</p>",
        );
    });

    it('reads a DC from the group of checks for an event from before 0.7.8', () => {
        const { design: old } = convertOne(
            variant((event) => {
                const check = event.objectives.R7kQ2mVn8xLp4sTa.obstacles.Hn3vB8qLz2Wk5rTy.skillChecks['1'];
                check.difficulty = { leveledDC: false, DC: 15 };
                for (const skill of Object.values(check.skills) as { difficulty?: unknown }[]) delete skill.difficulty;
            }),
        );
        expect(byId(old.obstacles, 'Hn3vB8qLz2Wk5rTy').options.map(({ dc }) => dc)).toEqual([
            { kind: 'fixed', value: 15 },
            { kind: 'fixed', value: 15 },
        ]);
    });
});

describe('convertSubsystemsExport of complications and opportunities', () => {
    it('keeps the free-text trigger at the head of the GM text, escaped, and leaves the trigger to the GM', () => {
        const auditor = byId(design.complications, 'Ks4pW9nBz7Lm2cXv');
        expect(auditor.gmText).toBe(
            "<p>The first time the party reaches 5 AP &amp; the auditor is &lt;awake&gt;</p><p>An auditor asks to see the party's papers.</p>",
        );
        expect(auditor.triggers).toEqual([]);
        expect(notesOf(notes, 'triggerAsText')).toEqual([
            {
                code: 'triggerAsText',
                elementId: 'Ks4pW9nBz7Lm2cXv',
                data: { text: 'The first time the party reaches 5 AP & the auditor is <awake>' },
            },
        ]);
    });

    it('keeps the results in use, with their AP as an effect', () => {
        expect(byId(design.complications, 'Ks4pW9nBz7Lm2cXv').results).toEqual({
            success: { gmText: '<p>The auditor moves on.</p>', playerText: '', effects: [] },
            failure: {
                gmText: '<p>The auditor sends a runner.</p>',
                playerText: '',
                effects: [{ kind: 'ap', amount: 1, pool: 'visible' }],
            },
            criticalFailure: {
                gmText: '<p>The auditor rings the bell.</p>',
                playerText: '',
                effects: [{ kind: 'ap', amount: 2, pool: 'visible' }],
            },
        });
    });

    it('sets who rolls and who is blocked, which the source does not say, and notes it', () => {
        expect(design.complications.map(({ rollers, blocks }) => ({ rollers, blocks }))).toEqual(
            Array(3).fill({ rollers: { kind: 'onePc' }, blocks: 'rollers' }),
        );
        // The Alarm Bell has no check, so nobody rolls and there is nothing assumed to note.
        expect(notesOf(notes, 'complicationRollersAssumed')).toEqual(
            ['Ks4pW9nBz7Lm2cXv', 'Bq7xT3mHn6Rw9kLd'].map((elementId) => ({
                code: 'complicationRollersAssumed',
                elementId,
                data: { rollers: 'onePc', blocks: 'rollers' },
            })),
        );
    });

    it('notes a result on a complication with IP that states less AP than the core result adds', () => {
        const { design: less, notes: lessNotes } = convertOne(
            variant((event) => {
                delete event.complications.Bq7xT3mHn6Rw9kLd.results.criticalFailure.awarenessPoints;
            }),
        );
        expect(byId(less.complications, 'Bq7xT3mHn6Rw9kLd').results.criticalFailure?.effects).toEqual([]);
        expect(notesOf(lessNotes, 'apCountedByCoreResult').map(({ data }) => data)).toEqual([
            { degree: 'failure', sourceAp: 1, coreAp: 1 },
            { degree: 'criticalFailure', sourceAp: 0, coreAp: 2 },
        ]);
    });

    it('keeps a negative AP on a result as an AP reduction, as preparation results do', () => {
        const { design: lower } = convertOne(
            variant((event) => {
                event.complications.Ks4pW9nBz7Lm2cXv.results.success.awarenessPoints = -1;
            }),
        );
        expect(byId(lower.complications, 'Ks4pW9nBz7Lm2cXv').results.success?.effects).toEqual([
            { kind: 'ap', amount: -1, pool: 'visible' },
        ]);
    });

    it('keeps a negative AP on a success of a complication with IP, where the core result adds none', () => {
        const { design: lower, notes: lowerNotes } = convertOne(
            variant((event) => {
                event.complications.Bq7xT3mHn6Rw9kLd.results.success.awarenessPoints = -1;
            }),
        );
        expect(byId(lower.complications, 'Bq7xT3mHn6Rw9kLd').results.success?.effects).toEqual([
            { kind: 'ap', amount: -1, pool: 'visible' },
        ]);
        expect(notesOf(lowerNotes, 'apCountedByCoreResult').map(({ data }) => data)).toEqual([
            expect.objectContaining({ degree: 'failure' }),
            expect.objectContaining({ degree: 'criticalFailure' }),
        ]);
    });

    it('adds only the AP beyond the core result on a complication with IP, which earns the core AP by itself', () => {
        const lock = byId(design.complications, 'Bq7xT3mHn6Rw9kLd');
        expect(lock.results.failure?.effects).toEqual([]);
        expect(lock.results.criticalFailure?.effects).toEqual([{ kind: 'ap', amount: 1, pool: 'visible' }]);
        expect(notesOf(notes, 'apCountedByCoreResult')).toEqual([
            {
                code: 'apCountedByCoreResult',
                elementId: 'Bq7xT3mHn6Rw9kLd',
                data: { degree: 'failure', sourceAp: 1, coreAp: 1 },
            },
            {
                code: 'apCountedByCoreResult',
                elementId: 'Bq7xT3mHn6Rw9kLd',
                data: { degree: 'criticalFailure', sourceAp: 3, coreAp: 2 },
            },
        ]);
    });

    it('keeps the IP of a complication worked on like an obstacle', () => {
        expect(byId(design.complications, 'Bq7xT3mHn6Rw9kLd').ip).toBe(2);
        expect(byId(design.complications, 'Ks4pW9nBz7Lm2cXv').ip).toBeUndefined();
    });

    it('makes the one result in use of a complication without a check its automatic result', () => {
        const bell = byId(design.complications, 'Vy1cN5sPq8Zf3tGm');
        expect(bell.options).toEqual([]);
        expect(bell.results).toEqual({});
        expect(bell.automaticResult).toEqual({
            gmText: '<p>Every head turns.</p>',
            playerText: '',
            effects: [{ kind: 'ap', amount: 1, pool: 'visible' }],
        });
    });

    it('resolves a complication without a check and with several results by the GM alone, and notes it', () => {
        const { design: several, notes: severalNotes } = convertOne(
            variant((event) => {
                event.complications.Vy1cN5sPq8Zf3tGm.results.success.inUse = true;
            }),
        );
        const bell = byId(several.complications, 'Vy1cN5sPq8Zf3tGm');
        expect(bell.automaticResult).toEqual({ gmText: '', playerText: '', effects: [] });
        expect(Object.keys(bell.results)).toEqual(['success', 'failure']);
        expect(notesOf(severalNotes, 'resultsWithoutCheck')).toEqual([
            {
                code: 'resultsWithoutCheck',
                elementId: 'Vy1cN5sPq8Zf3tGm',
                data: { degrees: ['success', 'failure'] },
            },
        ]);
    });

    it('makes an opportunity one the GM resolves by hand, as often as needed, and notes it', () => {
        expect(byId(design.opportunities, 'Mn9rD4wXk2Hv7bQs')).toMatchObject({
            name: 'Borrowed Uniform',
            gmText: '<p>The coat lets one PC walk the counting floor.</p>',
            requirements: { text: "A PC has the clerk's coat." },
            availability: 'repeatable',
            options: [],
            automaticResult: { gmText: '', playerText: '', effects: [] },
        });
        expect(notesOf(notes, 'opportunityResolvedByGm')).toEqual([
            { code: 'opportunityResolvedByGm', elementId: 'Mn9rD4wXk2Hv7bQs', data: {} },
        ]);
    });
});

describe('convertSubsystemsExport of preparation', () => {
    const activity = (id: string) => byId(design.preparation.activities, id);

    it('keeps the activities with their traits, cost, requirements, attempts and checks', () => {
        expect(activity('bribeContact')).toMatchObject({
            name: 'Bribe Contact',
            traits: ['downtime', 'secret'],
            hidden: false,
            cost: '<p>Ten gold pieces.</p>',
            requirements: { text: '<p>The party has a contact.</p>' },
            maxAttempts: 1,
        });
        expect(activity('bribeContact').options.map(({ roll, dc }) => ({ roll, dc }))).toEqual([
            { roll: { kind: 'skill', skill: 'deception' }, dc: { kind: 'level', adjustment: 'hard' } },
            { roll: { kind: 'skill', skill: 'diplomacy' }, dc: { kind: 'level', adjustment: 'hard' } },
        ]);
    });

    it('keeps a fake degree as fakeAs, its own text for the GM only, and its AP in the hidden pool', () => {
        const { failure, criticalFailure } = activity('bribeContact').results;
        expect(failure).toMatchObject({
            fakeAs: 'success',
            gmText: '<p>The porter takes the coin and tells the steward.</p>',
            playerText: '',
        });
        expect(failure?.effects[0]).toEqual({ kind: 'ap', amount: 1, pool: 'hidden' });
        expect(criticalFailure?.effects[0]).toEqual({ kind: 'ap', amount: 2, pool: 'hidden' });
    });

    it('shows players the text of a result that is not faked, as the module does', () => {
        expect(activity('gainContact').results.failure).toEqual({
            gmText: '<p>Nobody will talk.</p>',
            playerText: '<p>Nobody will talk.</p>',
            effects: [],
        });
        expect(activity('gainContact').results.criticalSuccess).toBeUndefined();
    });

    it('grants an Edge Point named by the edge label where players see a success: good if real, a dud if faked', () => {
        const grants = (id: string) =>
            Object.fromEntries(
                Object.entries(activity(id).results).map(([degree, result]) => [
                    degree,
                    result.effects.filter(({ kind }) => kind === 'grantEdgePoint'),
                ]),
            );
        expect(grants('bribeContact')).toEqual({
            success: [
                {
                    kind: 'grantEdgePoint',
                    edgePoint: {
                        kind: 'good',
                        name: 'Paid Porter',
                        playerText: '<p>The porter takes the coin.</p>',
                        gmTruth: '',
                    },
                },
            ],
            failure: [
                {
                    kind: 'grantEdgePoint',
                    edgePoint: {
                        kind: 'dud',
                        name: 'Paid Porter',
                        playerText: '<p>The porter takes the coin.</p>',
                        gmTruth: '<p>The porter takes the coin and tells the steward.</p>',
                    },
                },
            ],
            criticalFailure: [
                {
                    kind: 'grantEdgePoint',
                    edgePoint: {
                        kind: 'dud',
                        name: 'Paid Porter',
                        playerText: '<p>The porter takes the coin.</p>',
                        gmTruth: '<p>The porter tells the whole house.</p>',
                    },
                },
            ],
        });
        expect(grants('gainContact')).toMatchObject({ failure: [] });
        expect(notesOf(notes, 'edgePointGrantInferred').map(({ elementId, data }) => ({ elementId, data }))).toEqual([
            { elementId: 'gainContact', data: { degree: 'success', kind: 'good', basis: 'coreActivity' } },
            { elementId: 'gainContact', data: { degree: 'failure', kind: null, basis: 'coreActivity' } },
            { elementId: 'bribeContact', data: { degree: 'success', kind: 'good', basis: 'coreActivity' } },
            { elementId: 'bribeContact', data: { degree: 'failure', kind: 'dud', basis: 'coreActivity' } },
            { elementId: 'bribeContact', data: { degree: 'criticalFailure', kind: 'dud', basis: 'coreActivity' } },
        ]);
    });

    /** The fixture's Bribe Contact under another id, its results as the fixture has them. */
    const renamedBribe = (id: string) =>
        variant((event) => {
            const bribe = event.preparations.activities.bribeContact;
            delete event.preparations.activities.bribeContact;
            event.preparations.activities[id] = { ...bribe, id };
        });
    const grantKinds = (raw: Export, id: string) =>
        Object.fromEntries(
            Object.entries(byId(convertOne(raw).design.preparation.activities, id).results).map(([degree, result]) => [
                degree,
                result.effects.flatMap((effect) =>
                    effect.kind === 'grantEdgePoint' && typeof effect.edgePoint === 'object'
                        ? [effect.edgePoint.kind]
                        : [],
                ),
            ]),
        );

    it('grants the Edge Points GM Core gives for a core activity, known by the module default id', () => {
        expect(grantKinds(renamedBribe('scoutLocation'), 'scoutLocation')).toEqual({
            success: ['good'],
            failure: [],
            criticalFailure: ['cursed'],
        });
        expect(grantKinds(renamedBribe('forgeDocuments'), 'forgeDocuments')).toEqual({
            success: ['good'],
            failure: ['dud'],
            criticalFailure: ['cursed'],
        });
        expect(grantKinds(renamedBribe('gossip'), 'gossip')).toEqual({ success: [], failure: [], criticalFailure: [] });
    });

    it('for any other activity, grants where players are shown a success, and says the kind was assumed', () => {
        const raw = renamedBribe('tailTheSteward');
        expect(grantKinds(raw, 'tailTheSteward')).toEqual({
            success: ['good'],
            failure: ['dud'],
            criticalFailure: ['dud'],
        });
        expect(
            notesOf(convertOne(raw).notes, 'edgePointGrantInferred')
                .filter(({ elementId }) => elementId === 'tailTheSteward')
                .map(({ data }) => data),
        ).toEqual([
            { degree: 'success', kind: 'good', basis: 'shownDegree' },
            { degree: 'failure', kind: 'dud', basis: 'shownDegree' },
            { degree: 'criticalFailure', kind: 'dud', basis: 'shownDegree' },
        ]);
    });

    it('leaves out the activities when preparation is switched off, and notes how many there were', () => {
        const { design: off, notes: offNotes } = convertOne(
            variant((event) => {
                event.preparations.usesPreparation = false;
            }),
        );
        expect(off.preparation.activities).toEqual([]);
        expect(notesOf(offNotes, 'preparationNotUsed')).toEqual([
            { code: 'preparationNotUsed', data: { activities: 2 } },
        ]);
    });
});

describe('convertSubsystemsExport of what the design has no home for', () => {
    it('notes the text of the event and of an activity, the clock, and the live progress it ignores', () => {
        expect(notesOf(notes, 'textNotCarried')).toEqual([
            {
                code: 'textNotCarried',
                data: { field: 'premise', text: "<p>A moneychanger's hall keeps a forged deed in its vault.</p>" },
            },
            {
                code: 'textNotCarried',
                data: { field: 'gmNotes', text: '<p>The night clerk owes the party a favour.</p>' },
            },
            {
                code: 'textNotCarried',
                data: { field: 'background', text: 'icons/environment/settlement/market-stall.webp' },
            },
            {
                code: 'textNotCarried',
                elementId: 'gainContact',
                data: { field: 'description', text: '<p>Find a porter who will talk.</p>' },
            },
        ]);
        expect(notesOf(notes, 'coreClockAssumed')).toEqual([{ code: 'coreClockAssumed', data: {} }]);
        expect(design.clock).toEqual({ enabled: true, amount: 1, changes: [] });
    });

    it('ignores live progress: AP, IP, recorded outcomes and Edge Points held, and says how much there was', () => {
        expect(notesOf(notes, 'liveProgressIgnored')).toEqual([
            {
                code: 'liveProgressIgnored',
                data: {
                    started: true,
                    awarenessPoints: 4,
                    hiddenAwarenessPoints: 1,
                    infiltrationPoints: 5,
                    outcomes: 2,
                    edgePoints: 1,
                },
            },
        ]);
        expect(design.edgeLibrary).toEqual([]);
        expect(JSON.stringify(design)).not.toContain('Ep3wQ7nVb1Kc5xRt');
    });

    it('gives the same design whatever the live progress', () => {
        const fresh = convertOne(
            variant((event) => {
                event.started = false;
                event.awarenessPoints.current = 0;
                event.awarenessPoints.hidden = 0;
                event.edgePoints = {};
                event.complications.Ks4pW9nBz7Lm2cXv.resultsOutcome = null;
                event.objectives.Wc5nK8rTq3Yb6mZd.obstacles.Fx2hJ7tNw4Lc9pVb.infiltrationPoints.current = 0;
            }),
        );
        expect(fresh.design).toEqual(design);
    });

    it('writes no live progress note for an export with none', () => {
        const file = fixture();
        const event = file.infiltration[EVENT];
        event.started = false;
        event.awarenessPoints.current = 0;
        event.awarenessPoints.hidden = 0;
        event.edgePoints = {};
        event.complications.Ks4pW9nBz7Lm2cXv.resultsOutcome = null;
        event.complications.Bq7xT3mHn6Rw9kLd.infiltrationPoints.current = 0;
        event.preparations.activities.gainContact.results.success.nrOutcomes = 0;
        for (const objective of Object.values(event.objectives) as {
            obstacles: Record<string, Record<string, unknown>>;
        }[])
            for (const obstacle of Object.values(objective.obstacles)) {
                obstacle.infiltrationPoints = { current: 0, max: (obstacle.infiltrationPoints as { max: number }).max };
                obstacle.infiltrationPointData = {};
            }
        expect(notesOf(convertOne(file).notes, 'liveProgressIgnored')).toEqual([]);
    });
});

describe('convertSubsystemsExport of blank fields', () => {
    it('reads a blank fake degree as no fake, as the module does', () => {
        const { design: plain } = convertOne(
            variant((event) => {
                event.preparations.activities.bribeContact.results.failure.fakeDegreeOfSuccess = '';
            }),
        );
        const { failure } = byId(plain.preparation.activities, 'bribeContact').results;
        expect(failure?.fakeAs).toBeUndefined();
        expect(failure?.playerText).toBe('<p>The porter takes the coin and tells the steward.</p>');
        expect(failure?.effects[0]).toEqual({ kind: 'ap', amount: 1, pool: 'hidden' });
    });

    it('names an element with a blank name by its id', () => {
        const { design: unnamed, name } = convertOne(
            variant((event) => {
                event.name = '';
                event.objectives.R7kQ2mVn8xLp4sTa.name = '';
                event.objectives.R7kQ2mVn8xLp4sTa.obstacles.Hn3vB8qLz2Wk5rTy.name = '';
                event.complications.Ks4pW9nBz7Lm2cXv.name = '';
                event.opportunities.Mn9rD4wXk2Hv7bQs.name = '';
            }),
        );
        expect(name).toBe(EVENT);
        expect(byId(unnamed.objectives, 'R7kQ2mVn8xLp4sTa').name).toBe('R7kQ2mVn8xLp4sTa');
        expect(byId(unnamed.obstacles, 'Hn3vB8qLz2Wk5rTy').name).toBe('Hn3vB8qLz2Wk5rTy');
        expect(byId(unnamed.complications, 'Ks4pW9nBz7Lm2cXv').name).toBe('Ks4pW9nBz7Lm2cXv');
        expect(byId(unnamed.opportunities, 'Mn9rD4wXk2Hv7bQs').name).toBe('Mn9rD4wXk2Hv7bQs');
    });
});

describe('convertSubsystemsExport ids', () => {
    it('makes an id that is not a valid design id safe, and one already taken unique, and notes each', () => {
        const file = variant((event) => {
            event.objectives.R7kQ2mVn8xLp4sTa.id = 'gate house!';
            event.opportunities.Mn9rD4wXk2Hv7bQs.id = 'Wc5nK8rTq3Yb6mZd';
        });
        const { design: renamed, notes: renamedNotes } = convertOne(file);
        expect(renamed.objectives.map(({ id }) => id)).toContain('gate-house-');
        expect(renamed.opportunities[0].id).toBe('Wc5nK8rTq3Yb6mZd-2');
        expect(notesOf(renamedNotes, 'idChanged')).toEqual(
            expect.arrayContaining([
                { code: 'idChanged', elementId: 'gate-house-', data: { from: 'gate house!', to: 'gate-house-' } },
                {
                    code: 'idChanged',
                    elementId: 'Wc5nK8rTq3Yb6mZd-2',
                    data: { from: 'Wc5nK8rTq3Yb6mZd', to: 'Wc5nK8rTq3Yb6mZd-2' },
                },
            ]),
        );
        expect(checkDesign(renamed).filter(({ code }) => code === 'duplicateId')).toEqual([]);
    });

    it('converts every infiltration event in the file, each on its own', () => {
        const file = fixture();
        file.infiltration.Second00000000ab = { ...file.infiltration[EVENT], id: 'Second00000000ab', name: 'Second' };
        const result = convertSubsystemsExport(file);
        if (!result.ok) expect.fail('the export does not convert');
        expect(result.infiltrations.map(({ sourceId, name }) => ({ sourceId, name }))).toEqual([
            { sourceId: EVENT, name: 'The Gilded Lantern Exchange' },
            { sourceId: 'Second00000000ab', name: 'Second' },
        ]);
        const [first, second] = result.infiltrations.map(({ design: each }): Design => each);
        expect(second).toEqual(first);
    });
});

describe('convertSubsystemsExport of input that is not an export', () => {
    it.each([
        ['nothing', undefined],
        ['a string', 'pf2e-subsystems-export.json'],
        ['an array', []],
        ['an object without infiltrations', { influence: {}, chase: {} }],
    ])('returns errors for %s, and throws nothing', (_name, raw) => {
        const result = convertSubsystemsExport(raw);
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.errors.length).toBeGreaterThan(0);
    });

    it('returns an error when the file holds no infiltration', () => {
        expect(convertSubsystemsExport({ infiltration: {} })).toEqual({
            ok: false,
            errors: [{ path: ['infiltration'], code: 'noInfiltrations', data: {} }],
        });
    });

    it('returns the path to what is wrong inside an event', () => {
        const result = convertSubsystemsExport(
            variant((event) => {
                event.objectives.R7kQ2mVn8xLp4sTa.obstacles.Hn3vB8qLz2Wk5rTy.infiltrationPoints.max = 'one';
            }),
        );
        expect(result.ok).toBe(false);
        if (!result.ok)
            expect(result.errors[0].path).toEqual([
                'infiltration',
                EVENT,
                'objectives',
                'R7kQ2mVn8xLp4sTa',
                'obstacles',
                'Hn3vB8qLz2Wk5rTy',
                'infiltrationPoints',
                'max',
            ]);
    });

    it('returns an error, not a design, when what it converted does not parse as a design', () => {
        const result = convertSubsystemsExport(
            variant((event) => {
                event.awarenessPoints.breakpoints['1'].breakpoint = -3;
            }),
        );
        expect(result.ok).toBe(false);
        if (!result.ok)
            expect(result.errors[0]).toMatchObject({ path: ['infiltration', EVENT], code: 'designInvalid' });
    });
});
