import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_RESULTS } from '../../../src/rules/core-results';
import { improvisedFormFields, improvisedModel, objectiveChoices } from '../../../src/ui/gm-view/models/improvised';
import { improvisedCheck, improvisedCheckRemoved, improvisedResult, start } from '../../rules/reducer/helpers';
import { example, inputOf, run } from './helpers';
import { renderPart } from './render';

const objective = example.objectives.find(({ completion }) => completion.kind === 'ipTarget')!.id;
const check = (id: string, name: string, extra: { objective?: string } = {}) =>
    improvisedCheck({ check: id, name, effects: structuredClone(CORE_RESULTS), ...extra });

describe('improvisedModel', () => {
    it('lists the checks in creation order and leaves out removed ones', () => {
        const state = run(
            start('quiet-night'),
            check('abc', 'Bribe the lamplighter'),
            check('def', 'Pick the lock'),
            improvisedCheckRemoved('abc'),
            check('ghi', 'Climb the wall', { objective }),
        );
        expect(improvisedModel(inputOf(state)).map(({ id }) => id)).toEqual(['def', 'ghi']);
    });

    it('counts critical successes with successes and critical failures with failures', () => {
        const state = run(
            start('quiet-night'),
            check('abc', 'Bribe the lamplighter', { objective }),
            improvisedResult({ check: 'abc', degree: 'criticalSuccess' }),
            improvisedResult({ check: 'abc', degree: 'success' }),
            improvisedResult({ check: 'abc', degree: 'criticalFailure' }),
        );
        const [row] = improvisedModel(inputOf(state));
        expect(row.tally).toEqual({ successes: 2, failures: 1 });
        expect(row.objectiveName).toBe(example.objectives.find(({ id }) => id === objective)!.name);
    });

    it('marks the picked PC, and accepts a result with none', () => {
        const state = run(start('quiet-night'), check('abc', 'Bribe the lamplighter'));
        const none = improvisedModel(inputOf(state))[0];
        expect(none.pcs.some(({ picked }) => picked)).toBe(false);
        const picked = improvisedModel(inputOf(state, { pickedPcs: new Map([['abc', 'pc2']]) }))[0];
        expect(picked.pcs.filter(({ picked: on }) => on).map(({ id }) => id)).toEqual(['pc2']);
    });
});

describe('objectiveChoices', () => {
    const ipTargets = example.objectives.filter(({ completion }) => completion.kind === 'ipTarget');

    it('offers the objectives that count IP, with the check its own selected', () => {
        expect(objectiveChoices(example, objective)).toEqual(
            ipTargets.map(({ id, name }) => ({ id, name, selected: id === objective })),
        );
        expect(objectiveChoices(example, undefined).some(({ selected }) => selected)).toBe(false);
    });

    it('keeps an objective the design lost, selected and marked missing, so saving the form keeps it', () => {
        const choices = objectiveChoices(example, 'gone');
        expect(choices.at(-1)).toEqual({ id: 'gone', selected: true, missing: true });
        expect(choices.filter(({ selected }) => selected)).toHaveLength(1);
    });
});

describe('improvisedFormFields', () => {
    const numbers = {
        'ip-criticalSuccess': 3,
        'ap-criticalSuccess': 0,
        'ip-success': 1,
        'ap-success': 0,
        'ip-failure': 0,
        'ap-failure': 1,
        'ip-criticalFailure': 0,
        'ap-criticalFailure': 2,
    };

    it('is undefined without a name', () => {
        expect(improvisedFormFields({ name: '  ', objective: '', ...numbers }, 'abc')).toBeUndefined();
    });

    it('reads the eight numbers, and an empty objective means a tally only', () => {
        const counted = improvisedFormFields({ name: 'Bribe', objective, ...numbers }, 'abc');
        expect(counted).toEqual({
            check: 'abc',
            name: 'Bribe',
            objective,
            effects: {
                criticalSuccess: { ip: 3, ap: 0 },
                success: { ip: 1, ap: 0 },
                failure: { ip: 0, ap: 1 },
                criticalFailure: { ip: 0, ap: 2 },
            },
        });
        const tally = improvisedFormFields({ name: 'Bribe', objective: '', ...numbers }, 'abc')!;
        expect(tally.objective).toBeUndefined();
        expect(tally.effects.criticalSuccess).toEqual({ ip: 0, ap: 0 });
    });

    it('keeps an objective the design lost, with its IP, for when it comes back', () => {
        const kept = improvisedFormFields({ name: 'Bribe', objective: 'gone', ...numbers }, 'abc')!;
        expect(kept.objective).toBe('gone');
        expect(kept.effects.criticalSuccess).toEqual({ ip: 3, ap: 0 });
    });
});

describe('the improvised section', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('shows each check with its tally, and a New improvised check button beside the Edge Point ones', async () => {
        const state = run(
            start('quiet-night'),
            check('abc', 'Bribe the lamplighter'),
            improvisedResult({ check: 'abc', degree: 'success' }),
            improvisedResult({ check: 'abc', degree: 'failure' }),
        );
        const html = await renderPart('right', inputOf(state));
        expect(html).toContain('gm-improvised');
        expect(html).toContain('Bribe the lamplighter');
        expect(html).toContain('1 success, 1 failure');
        expect(html).toContain('data-action="newImprovisedCheck"');
        expect(html).toContain('data-action="improvisedResult"');
        const buttons = html.match(/<button[^>]*data-action="improvisedResult"[^>]*>/g) ?? [];
        expect(buttons).toHaveLength(4);
        expect(buttons.filter((button) => /\sdisabled/.test(button))).toEqual([]);
        expect(html.indexOf('data-action="newEdgePoint" data-poisoned="true"')).toBeLessThan(
            html.indexOf('data-action="newImprovisedCheck"'),
        );
    });

    it('words the tally in the singular or the plural, in Full view and in the list', async () => {
        const state = run(
            start('quiet-night'),
            check('abc', 'Bribe the lamplighter'),
            improvisedResult({ check: 'abc', degree: 'success' }),
            improvisedResult({ check: 'abc', degree: 'criticalSuccess' }),
        );
        for (const part of ['right', 'list'] as const)
            expect(await renderPart(part, inputOf(state))).toContain('2 successes, 0 failures');
    });

    it('says on each result button what the degree does, with a sign and no zero part', async () => {
        const effects = {
            criticalSuccess: { ip: 2, ap: 0 },
            success: { ip: 1, ap: 0 },
            failure: { ip: 0, ap: 1 },
            criticalFailure: { ip: 0, ap: 2 },
        };
        const state = run(start('quiet-night'), improvisedCheck({ check: 'abc', name: 'Bribe', objective, effects }));
        const html = await renderPart('right', inputOf(state));
        const button = (degree: string) =>
            html.match(
                new RegExp(
                    `<button[^>]*data-degree="${degree}"[^>]*data-action="improvisedResult"[\\s\\S]*?</button>|<button[^>]*data-action="improvisedResult"[^>]*data-degree="${degree}"[\\s\\S]*?</button>`,
                ),
            )?.[0] ?? '';
        expect(button('criticalSuccess')).toContain('+2 IP');
        expect(button('success')).toContain('+1 IP');
        expect(button('success')).not.toContain('AP');
        expect(button('failure')).toContain('+1 AP');
        expect(button('criticalFailure')).toContain('+2 AP');
    });
});

describe('the log lines of improvised checks', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('name the check in its definition, its results and its removal, so two checks are told apart', async () => {
        const state = run(
            start('quiet-night'),
            check('abc', 'Bribe the lamplighter'),
            check('def', 'Pick the lock'),
            improvisedResult({ check: 'abc', degree: 'success' }),
            improvisedResult({ check: 'def', degree: 'failure' }),
            improvisedCheckRemoved('def'),
        );
        const html = await renderPart('focus', inputOf(state, { focused: { kind: 'log' } }));
        for (const line of [
            'Improvised check Bribe the lamplighter set',
            'Improvised check Pick the lock set',
            'Success on Bribe the lamplighter',
            'Failure on Pick the lock',
            'Improvised check Pick the lock removed',
        ])
            expect(html).toContain(line);
    });
});
