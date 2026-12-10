import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_RESULTS } from '../../../src/rules/core-results';
import { reduce } from '../../../src/rules/reducer';
import type { RunState } from '../../../src/rules/reducer/state';
import { type FocusKey, type FocusKind, focusGroups, initialFocus } from '../../../src/ui/gm-view/models/focus';
import {
    adjustAp,
    complicationResolved,
    complicationTriggered,
    endRound,
    improvisedCheck,
    logOf,
    markObjectiveComplete,
    opportunityResult,
    result,
    start,
} from '../../rules/reducer/helpers';
import { language } from '../language-stub';
import { example, inputOf, run } from './helpers';
import { renderPart } from './render';

afterEach(() => vi.unstubAllGlobals());

const quiet = () => run(start('quiet-night'));
/** Curious Porter waits, on Kess. */
const porterWaits = () => run(start('quiet-night'), complicationTriggered('curious-porter', 'pc2'));
/** The Watch Sergeant's timer has fired: it waits for Apply or Dismiss. */
const sergeantFired = () => run(start('quiet-night'), adjustAp('visible', 10), endRound(), endRound(), endRound());
/** A result on an obstacle the design does not have: an orphaned event, `e2`. */
const orphaned = () =>
    reduce(example, { members: [], level: 5 }, logOf(start('quiet-night'), result('gone', 'success')));
/** One improvised check, "Bribe the lamplighter", toward the second objective. */
const bribe = () =>
    run(
        start('quiet-night'),
        improvisedCheck({
            check: 'bribe',
            name: 'Bribe the lamplighter',
            objective: 'reach-the-ledger',
            effects: structuredClone(CORE_RESULTS),
        }),
    );

const buttons = (html: string, action: string) =>
    html.match(new RegExp(`<button[^>]*data-action="${action}"[^>]*>`, 'g')) ?? [];

const focusOn = (key: FocusKey, state: RunState = quiet()) => renderPart('focus', inputOf(state, { focused: key }));

describe('the list part', () => {
    const wharfDoor: FocusKey = { kind: 'obstacle', id: 'wharf-door' };

    it('marks the focused row with aria-current, and every row is a focusItem button', async () => {
        const html = await renderPart('list', inputOf(quiet(), { focused: wharfDoor }));
        const current = html.match(/<button[^>]*aria-current="true"[^>]*>/g) ?? [];
        expect(current).toHaveLength(1);
        expect(current[0]).toContain('data-key="obstacle:wharf-door"');
        const rows = focusGroups(inputOf(quiet()), wharfDoor, new Set()).flatMap((group) => [
            ...(group.heading ? [group.heading] : []),
            ...group.rows,
        ]);
        expect(buttons(html, 'focusItem')).toHaveLength(rows.length);
        for (const row of rows) expect(html).toContain(`data-key="${row.key}"`);
    });

    it('starts on the rules pick when nothing is focused yet', async () => {
        const html = await renderPart('list', inputOf(porterWaits()));
        const current = html.match(/<button[^>]*aria-current="true"[^>]*>/g) ?? [];
        expect(current.every((tag) => tag.includes('data-key="complication:curious-porter"'))).toBe(true);
        expect(current.length).toBeGreaterThan(0);
    });

    it('says nothing waits when Needs you is empty, and counts it when something waits', async () => {
        expect(await renderPart('list', inputOf(quiet()))).toContain('Nothing waits.');
        const waiting = await renderPart('list', inputOf(porterWaits()));
        expect(waiting).not.toContain('Nothing waits.');
        expect(waiting).toContain('Needs you');
    });

    it('words every row and group from the language file', async () => {
        const inputs = [
            ...[quiet(), porterWaits(), sergeantFired(), bribe()].map((state) => inputOf(state)),
            inputOf(orphaned(), { members: [] }),
        ];
        for (const input of inputs) expect(await renderPart('list', input)).not.toContain('PF2EInfiltrator.');
        const html = await renderPart('list', inputOf(bribe()));
        expect(html).toContain('Bribe the lamplighter');
        expect(html).toContain('Awareness');
        expect(html).toContain('Design check');
    });

    it('words a status the rest of the view already words with that same line', () => {
        const { GmView } = language.PF2EInfiltrator;
        for (const status of ['fired', 'available', 'complete', 'skipped'])
            expect(GmView.Focus.Status).not.toHaveProperty(status);
        expect([GmView.Fired, GmView.Available, GmView.Complete, GmView.Skipped]).toEqual([
            'Fired',
            'Available',
            'Complete',
            'Skipped',
        ]);
    });

    it('words the states that only come later: resolved, complete, unavailable, fired', async () => {
        const later = run(
            start('quiet-night'),
            complicationTriggered('curious-porter', 'pc2'),
            complicationResolved({ complication: 'curious-porter', degree: 'success', pc: 'pc2' }),
            markObjectiveComplete(example.objectives[0].id),
            ...example.opportunities.map(({ id }) => opportunityResult({ opportunity: id, degree: 'success' })),
        );
        const html = await renderPart('list', inputOf(later, { collapsedToggles: new Set(['needs']) }));
        expect(html).not.toContain('PF2EInfiltrator.');
        for (const words of ['Resolved', 'Not triggered', 'Complete, ', 'Unavailable']) expect(html).toContain(words);
        expect(await renderPart('list', inputOf(sergeantFired()))).toContain('Fired');
    });

    it('has a collapse toggle per group and New improvised check in the improvised group', async () => {
        const html = await renderPart('list', inputOf(quiet()));
        const groups = focusGroups(inputOf(quiet()), wharfDoor, new Set());
        expect(buttons(html, 'toggleGroup')).toHaveLength(groups.length);
        for (const { id } of groups) expect(html).toContain(`data-group="${id}"`);
        expect(buttons(html, 'newImprovisedCheck')).toHaveLength(1);
    });

    it('labels each collapse toggle by what it does to which group, not by the title alone', async () => {
        const [first] = example.objectives;
        const state = run(start('quiet-night'), markObjectiveComplete(first.id));
        const html = await renderPart('list', inputOf(state));
        expect(html).toMatch(new RegExp(`data-group="objective:${first.id}"[^>]*aria-label="Expand ${first.name}"`));
        expect(html).toMatch(/data-group="opportunities"[^>]*aria-label="Collapse Opportunities"/);
    });

    it('draws a collapsed group by its heading alone', async () => {
        const [first] = example.objectives;
        const state = run(start('quiet-night'), markObjectiveComplete(first.id));
        const html = await renderPart('list', inputOf(state));
        expect(html).toContain(`data-key="objective:${first.id}"`);
        expect(html).toMatch(new RegExp(`data-group="objective:${first.id}"[^>]*aria-expanded="false"`));
        for (const obstacle of first.obstacles) expect(html).not.toContain(`data-key="obstacle:${obstacle}"`);
    });
});

describe('the focus part', () => {
    it('draws an obstacle with its result buttons', async () => {
        const html = await focusOn({ kind: 'obstacle', id: 'wharf-door' });
        const results = buttons(html, 'result');
        expect(results).toHaveLength(4);
        expect(results.every((tag) => tag.includes('data-obstacle="wharf-door"'))).toBe(true);
        expect(buttons(html, 'adjustIp')).toHaveLength(2);
        expect(buttons(html, 'markObstacleOvercome')).toHaveLength(1);
    });

    it("names an obstacle's objective beside its kind", async () => {
        const html = await focusOn({ kind: 'obstacle', id: 'wharf-door' });
        const objective = example.objectives.find(({ obstacles }) => obstacles.includes('wharf-door'));
        expect(html).toMatch(new RegExp(`gm-focus-kind">Obstacle, ${objective?.name}<`));
    });

    it('draws only the kind for an item that sits in no objective', async () => {
        const html = await focusOn({ kind: 'log' });
        expect(html).toMatch(/gm-focus-kind">[^,<]+</);
    });

    it('draws a waiting complication with its attention controls', async () => {
        const html = await focusOn({ kind: 'complication', id: 'curious-porter' }, porterWaits());
        expect(html).toContain('data-action="dismissComplication" data-complication="curious-porter"');
        expect(html).toContain('gm-attention-item');
    });

    it('offers Trigger on a complication that does not wait', async () => {
        const html = await focusOn({ kind: 'complication', id: 'roll-call' });
        const trigger = buttons(html, 'triggerComplication');
        expect(trigger).toHaveLength(1);
        expect(trigger[0]).toContain('data-complication="roll-call"');
        expect(buttons(html, 'dismissComplication')).toHaveLength(0);
    });

    it('draws an improvised check with the Full view partial', async () => {
        const html = await focusOn({ kind: 'improvised', id: 'bribe' }, bribe());
        expect(html).toContain('gm-improvised-check');
        expect(html).toContain('Bribe the lamplighter');
        expect(buttons(html, 'improvisedResult')).toHaveLength(4);
        expect(buttons(html, 'editImprovisedCheck')).toHaveLength(1);
        expect(buttons(html, 'removeImprovisedCheck')).toHaveLength(1);
    });

    it('puts the reminders above the log', async () => {
        const state = run(start('quiet-night'), result('coal-chute', 'criticalFailure', { pc: 'pc1' }), endRound());
        const html = await focusOn({ kind: 'log' }, state);
        expect(html).toContain('gm-reminders');
        expect(html.indexOf('gm-reminders')).toBeLessThan(html.indexOf('gm-log'));
        expect(buttons(html, 'setUndone').length).toBeGreaterThan(0);
    });

    it('draws an objective with its progress, off-card counter, Mark complete and hidden toggle, without its obstacles', async () => {
        const [first] = example.objectives;
        const html = await focusOn({ kind: 'objective', id: first.id });
        expect(html).toContain(first.name);
        expect(html).toContain('gm-objective');
        expect(buttons(html, 'adjustProgress')).toHaveLength(2);
        expect(buttons(html, 'markObjectiveComplete')).toHaveLength(1);
        expect(buttons(html, 'setObjectiveHidden')).toHaveLength(1);
        expect(buttons(html, 'result')).toHaveLength(0);
        expect(html).not.toContain('gm-obstacle');
    });

    it('says when the focused item is gone, and offers the rules pick', async () => {
        const input = inputOf(quiet(), { focused: { kind: 'obstacle', id: 'gone' } });
        const html = await renderPart('focus', input);
        expect(html).toContain('gm-focus-lost');
        const offered = buttons(html, 'focusItem');
        expect(offered).toHaveLength(1);
        const pick = initialFocus(input);
        expect(offered[0]).toContain(`data-key="${pick.kind}:${pick.id}"`);
        expect(html).not.toContain('PF2EInfiltrator.');
    });

    /** Every kind of pane, focused on something that exists, and a control the spec (5.5) puts there. */
    const panes: Record<FocusKind, { key: FocusKey; state: () => RunState; control: string }> = {
        obstacle: { key: { kind: 'obstacle', id: 'night-clerks' }, state: quiet, control: 'data-action="result"' },
        objective: {
            key: { kind: 'objective', id: 'reach-the-ledger' },
            state: quiet,
            control: 'data-action="markObjectiveComplete"',
        },
        opportunity: {
            key: { kind: 'opportunity', id: 'listen-at-the-stair' },
            state: quiet,
            control: 'data-action="opportunityResult"',
        },
        complication: {
            key: { kind: 'complication', id: 'curious-porter' },
            state: porterWaits,
            control: 'data-action="resolveComplication"',
        },
        timer: {
            key: { kind: 'timer', id: 'watch-sergeant' },
            state: sergeantFired,
            control: 'data-action="applyTimer"',
        },
        orphan: { key: { kind: 'orphan', id: 'e2' }, state: orphaned, control: 'data-action="setUndone"' },
        improvised: {
            key: { kind: 'improvised', id: 'bribe' },
            state: bribe,
            control: 'data-action="improvisedResult"',
        },
        awareness: { key: { kind: 'awareness' }, state: quiet, control: 'gm-track' },
        edgePoints: { key: { kind: 'edgePoints' }, state: quiet, control: 'data-action="grantFromLibrary"' },
        timers: { key: { kind: 'timers' }, state: quiet, control: 'data-action="startTimer"' },
        flags: { key: { kind: 'flags' }, state: quiet, control: 'data-action="setFlag"' },
        shown: { key: { kind: 'shown' }, state: quiet, control: 'gm-shown-cards' },
        designCheck: { key: { kind: 'designCheck' }, state: quiet, control: 'gm-design-check' },
        log: { key: { kind: 'log' }, state: quiet, control: 'gm-log' },
    };

    it.each(Object.entries(panes))(
        'draws the %s pane with its controls, every word from the language file',
        async (_kind, pane) => {
            const noParty = pane.key.kind === 'orphan' ? { members: [] } : {};
            const html = await renderPart('focus', inputOf(pane.state(), { focused: pane.key, ...noParty }));
            expect(html).toContain(pane.control);
            expect(html).not.toContain('gm-focus-lost');
            expect(html).not.toContain('PF2EInfiltrator.');
        },
    );
});

describe('the layout part', () => {
    it('has both layouts as buttons, the current one pressed', async () => {
        for (const layout of ['focus', 'full'] as const) {
            const html = await renderPart('layout', inputOf(quiet(), { layout }));
            const toggles = buttons(html, 'setLayout');
            expect(toggles).toHaveLength(2);
            const pressed = toggles.filter((tag) => tag.includes('aria-pressed="true"'));
            expect(pressed).toHaveLength(1);
            expect(pressed[0]).toContain(`data-layout="${layout}"`);
        }
    });

    // The layout changes only the Run tab, so the toggle belongs to that tab and Foundry hides it with the tab.
    it('is part of the Run tab', async () => {
        const html = await renderPart('layout', inputOf(quiet()));
        const root = html.trim().split('>')[0];
        expect(root).toMatch(/class="[^"]*\btab\b[^"]*\bactive\b/);
        expect(root).toContain('data-group="primary"');
        expect(root).toContain('data-tab="run"');
    });
});
