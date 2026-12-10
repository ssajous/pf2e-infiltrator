import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withGrantSnapshot } from '../../../src/rules/grants';
import { migrateDesign } from '../../../src/rules/migrations';
import { reduce } from '../../../src/rules/reducer';
import { parseDesign } from '../../../src/rules/schema/design';
import type { Log } from '../../../src/rules/schema/run';
import { type Step, edgePointSpend, extraDay, partyOf, preparationResult, start } from './helpers';

const journal = JSON.parse(
    readFileSync(new URL('../../../examples/example-infiltration.json', import.meta.url), 'utf8'),
);
const parsed = parseDesign(migrateDesign(journal.pages[0].system));
if (!parsed.ok) throw new Error(`the example design does not parse: ${JSON.stringify(parsed.errors)}`);
const example = parsed.design;
const party = partyOf(4, 5);

/** A log built the way the Foundry layer builds one: each event records what it grants before it is appended. */
function logOf(...steps: Step[]): Log {
    return steps.reduce<Log>((log, step, index) => {
        const id = `e${index + 1}`;
        const event = step({ id, seq: index + 1, time: 1000 + index, user: 'gm' });
        return { ...log, [id]: withGrantSnapshot(example, party, log, event) };
    }, {});
}
const run = (...steps: Step[]) => reduce(example, party, logOf(...steps));

const firstDay = [
    preparationResult({ activity: 'gain-contact', degree: 'success', pc: 'pc1', option: 'befriend' }),
    preparationResult({ activity: 'bribe-contact', degree: 'failure', pc: 'pc2' }),
    preparationResult({ activity: 'forge-documents', degree: 'success', pc: 'pc3' }),
    preparationResult({ activity: 'scout-location', degree: 'criticalFailure', pc: 'pc4' }),
];
const secondDay = [
    ...firstDay,
    extraDay('second-day'),
    preparationResult({ activity: 'gossip', degree: 'criticalFailure', pc: 'pc1' }),
];

describe('the preparation of the example design', () => {
    it('opens with five attempts for the party, one for each PC, and the bribe waiting for a contact', () => {
        const { preparation } = run();
        expect(preparation).toMatchObject({ locked: false, days: 1, attempts: 0, attemptsLeft: 5 });
        expect(preparation.pcs.pc1).toEqual({ attempts: 0, attemptsLeft: 1 });
        expect(preparation.activities['bribe-contact']).toMatchObject({
            available: false,
            unavailable: 'requirements',
        });
        expect(preparation.activities['gain-contact']).toMatchObject({ available: true, attemptsLeft: 2 });
    });

    it('opens the bribe once a contact is gained, and gives the new Edge Point to the PC who gained it', () => {
        const state = run(firstDay[0]);
        expect(state.preparation.activities['bribe-contact'].available).toBe(true);
        expect(state.edgePoints).toEqual([
            expect.objectContaining({ id: 'e1-1', holder: 'pc1', poisoned: false, suggests: 'success' }),
        ]);
        expect(state.edgePoints[0].edgePoint.name).toBe('A Friend in the Kitchens');
    });

    it('hands out a dud and a cursed Edge Point behind results the players see as successes', () => {
        const state = run(...firstDay);
        expect(
            state.edgePoints.map(({ holder, edgePoint, poisoned, suggests }) => [
                holder,
                edgePoint.name,
                poisoned,
                suggests,
            ]),
        ).toEqual([
            ['pc1', 'A Friend in the Kitchens', false, 'success'],
            ['pc2', "A Dockworker's Pass", true, undefined],
            ['pc3', 'A Forged Manifest', false, 'success'],
            ['pc4', 'A Floor Plan of the House', true, 'criticalFailure'],
        ]);
        expect(state.preparation.activities['bribe-contact'].results).toEqual([
            { event: 'e2', pc: 'pc2', degree: 'failure', shown: 'success' },
        ]);
        expect(state.preparation.activities['scout-location'].results[0]).toMatchObject({
            degree: 'criticalFailure',
            shown: 'success',
        });
    });

    it('keeps what the botched bribe cost out of sight, in the hidden pool', () => {
        const state = run(...firstDay);
        expect(state.ap).toMatchObject({ visible: 0, hidden: 1, total: 1 });
        expect(state.log[1].changes).toEqual([
            { kind: 'edgePointGranted', edgePoint: 'e2-1' },
            { kind: 'ap', pool: 'hidden', amount: 1 },
        ]);
    });

    it('has used every PC and all but one of the party attempts after the first day', () => {
        const { preparation } = run(...firstDay);
        expect(preparation).toMatchObject({ attempts: 4, attemptsLeft: 1 });
        expect(Object.values(preparation.pcs)).toEqual(Array(4).fill({ attempts: 1, attemptsLeft: 0 }));
    });

    it('buys a second day at a hidden cost, which opens the limits again', () => {
        const state = run(...firstDay, extraDay('second-day'));
        expect(state.ap.hidden).toBe(2);
        expect(state.preparation).toMatchObject({
            days: 2,
            attemptsLeft: 6,
            extraDays: { 'second-day': { taken: true } },
        });
        expect(state.preparation.pcs.pc1).toEqual({ attempts: 1, attemptsLeft: 1 });
    });

    // GM Core gives a critical failure to Forge Documents a false Edge Point that turns the check it is used on into
    // a critical failure (pf2e-infiltration skill, core-rules.md section 8). Without a result of its own it would
    // use the failure's, which is only a dud.
    it('gives a critical failure at forging a cursed manifest that looks like the real one', () => {
        const forged = (degree: 'success' | 'failure' | 'criticalFailure') =>
            run(preparationResult({ activity: 'forge-documents', degree, pc: 'pc3' }));
        const [real] = forged('success').edgePoints;
        const [dud] = forged('failure').edgePoints;
        const [cursed] = forged('criticalFailure').edgePoints;
        expect([real.edgePoint.kind, dud.edgePoint.kind, cursed.edgePoint.kind]).toEqual(['good', 'dud', 'cursed']);
        expect(cursed.suggests).toBe('criticalFailure');
        const seenByPlayers = ({ edgePoint: { name, playerText, restriction } }: typeof real) => ({
            name,
            playerText,
            restriction,
        });
        expect(seenByPlayers(cursed)).toEqual(seenByPlayers(real));
        expect(seenByPlayers(dud)).toEqual(seenByPlayers(real));
        expect(forged('criticalFailure').preparation.activities['forge-documents'].results[0].shown).toBe('success');
    });

    it('lets no critical degree of an activity fall back to a result the rules reference contradicts', () => {
        const grantsOf = (activity: string, degree: 'criticalSuccess' | 'criticalFailure') => {
            const state = run(
                preparationResult({ activity: 'gain-contact', degree: 'success', pc: 'pc1' }),
                preparationResult({ activity, degree, pc: 'pc2' }),
            );
            return {
                kinds: state.edgePoints.slice(1).map(({ edgePoint }) => edgePoint.kind),
                hiddenAp: state.ap.hidden,
            };
        };
        // Bribe Contact: a critical failure is the failure's false Edge Point and 2 AP. Scout Location: a cursed one.
        expect(grantsOf('bribe-contact', 'criticalFailure')).toEqual({ kinds: ['dud'], hiddenAp: 2 });
        expect(grantsOf('scout-location', 'criticalFailure')).toEqual({ kinds: ['cursed'], hiddenAp: 0 });
        // Secure Disguises has no critical failure of its own in the reference: it is as the failure, nothing held.
        expect(grantsOf('secure-disguises', 'criticalFailure')).toEqual({ kinds: [], hiddenAp: 0 });
        // A critical success is as a success wherever the reference gives no more: one true Edge Point.
        for (const activity of ['bribe-contact', 'forge-documents', 'scout-location', 'secure-disguises']) {
            expect(grantsOf(activity, 'criticalSuccess')).toEqual({ kinds: ['good'], hiddenAp: 0 });
        }
        // Gossip's critical success has its own result, the bonus, and grants nothing.
        expect(grantsOf('gossip', 'criticalSuccess')).toEqual({ kinds: [], hiddenAp: 0 });
    });

    it('shows a critical failure at gossip as a plain failure, and notes the penalty for the GM', () => {
        const state = run(...secondDay);
        expect(state.preparation.activities.gossip.results).toEqual([
            { event: 'e6', pc: 'pc1', degree: 'criticalFailure', shown: 'failure' },
        ]);
        expect(state.ap.hidden).toBe(3);
        expect(state.log[5].changes).toEqual([
            { kind: 'ap', pool: 'hidden', amount: 1 },
            { kind: 'bonusNote', text: "-2 circumstance penalty to this character's next preparation check." },
        ]);
    });

    it('locks when the infiltration starts, with the hidden Awareness Points already counting', () => {
        const state = run(...secondDay, start('quiet-night'));
        expect(state.preparation.locked).toBe(true);
        expect(state).toMatchObject({ phase: 'infiltration', ap: { visible: 0, hidden: 3, total: 3 } });
        expect(state.awareness.band).toBe('calm');
    });

    it('says where the restricted manifest is meant to be used', () => {
        const state = run(...secondDay, start('quiet-night'));
        expect(state.obstacles['wharf-door'].usableEdgePoints).toEqual(['e1-1', 'e2-1', 'e3-1', 'e4-1']);
        expect(state.obstacles['strongroom-door'].usableEdgePoints).toEqual(['e1-1', 'e2-1', 'e4-1']);
        expect(state.complications['curious-porter'].usableEdgePoints).toContain('e3-1');
    });

    it('marks the cursed floor plan used when it is spent and tells the GM to press critical failure', () => {
        const state = run(...secondDay, start('quiet-night'), edgePointSpend('e4-1'));
        const plan = state.edgePoints.find(({ id }) => id === 'e4-1');
        expect(plan).toMatchObject({ spent: true, suggests: 'criticalFailure' });
        expect(state.obstacles['wharf-door'].usableEdgePoints).toEqual(['e1-1', 'e2-1', 'e3-1']);
    });

    it('keeps every Edge Point as granted when the library is emptied and the activities are removed', () => {
        const log = logOf(...firstDay);
        const before = reduce(example, party, log).edgePoints;
        const gutted = { ...example, edgeLibrary: [], preparation: { ...example.preparation, activities: [] } };
        const after = reduce(gutted, party, log);
        expect(after.edgePoints).toEqual(before);
        expect(after.orphans).toHaveLength(4);
    });
});
