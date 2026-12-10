import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasActedModel } from '../../../src/ui/gm-view/models/party';
import { partyBarModel } from '../../../src/ui/gm-view/models/party-bar';
import { adjustAp, start } from '../../rules/reducer/helpers';
import { language } from '../language-stub';
import { example, inputOf, run } from './helpers';
import { renderPart } from './render';

const quiet = () => run(start('quiet-night'));
/** Roll Call waits from the first Roused threshold and holds up every PC. */
const held = () => run(start('quiet-night'), adjustAp('visible', 10));

afterEach(() => vi.unstubAllGlobals());

describe('hasActedModel status', () => {
    it('is held for a PC a waiting complication blocks, even one who acted', () => {
        const rows = hasActedModel(inputOf(held(), { hasActed: ['pc2'] }));
        expect(rows.map(({ status }) => status)).toEqual(['held', 'held', 'held', 'held']);
    });

    it('is acted for a PC who has acted and to act for the rest', () => {
        const rows = hasActedModel(inputOf(quiet(), { hasActed: ['pc2'] }));
        expect(rows.map(({ status }) => status)).toEqual(['toAct', 'acted', 'toAct', 'toAct']);
    });
});

describe('partyBarModel', () => {
    it('counts only the PCs still to act, and the cards players see', () => {
        const shown = [{ subject: { kind: 'preparation' as const }, to: 'everyone' as const }];
        const model = partyBarModel(inputOf(quiet(), { hasActed: ['pc1'], shown }));
        expect(model).toMatchObject({ toAct: 3, shownCount: 1, noParty: false });
        expect(model.members).toHaveLength(4);
        expect(partyBarModel(inputOf(held())).toAct).toBe(0);
    });

    it('with no party the party bar shows the notice and no chips', async () => {
        const input = inputOf(quiet(), { members: [], partyFound: false });
        expect(partyBarModel(input)).toMatchObject({ noParty: true, members: [], toAct: 0 });
        const html = await renderPart('command', input);
        expect(html).toContain('There is no active party');
        expect(html).not.toContain('data-action="toggleHasActed"');
    });
});

describe('the command part', () => {
    const render = (extra = {}) => renderPart('command', inputOf(quiet(), extra));
    const buttons = (html: string, action: string) =>
        html.match(new RegExp(`<button[^>]*data-action="${action}"[^>]*>`, 'g')) ?? [];

    it('has the minus and plus of both pools, End round, Pause and the jump', async () => {
        const html = await render();
        expect(
            buttons(html, 'adjustAp').map((tag) => tag.match(/data-pool="(\w+)"[^>]*data-amount="(-?1)"/)?.slice(1)),
        ).toEqual([
            ['visible', '-1'],
            ['visible', '1'],
            ['hidden', '-1'],
            ['hidden', '1'],
        ]);
        expect(buttons(html, 'endRound')).toHaveLength(1);
        expect(buttons(html, 'togglePause')).toHaveLength(1);
        expect(buttons(html, 'jump')).toHaveLength(1);
        expect(html).toContain('Jump to Uneasy (+4 AP)');
    });

    it('offers every design AP reason as its own button, not a select', async () => {
        const html = await render();
        const reasons = buttons(html, 'apReason');
        expect(reasons).toHaveLength(example.awareness.reasons.length);
        for (const { id } of example.awareness.reasons) expect(html).toContain(`data-reason="${id}"`);
        expect(html).not.toContain('<select');
    });

    it('draws one chip per PC with its status in words', async () => {
        const html = await render({ hasActed: ['pc2'] });
        expect(buttons(html, 'toggleHasActed')).toHaveLength(4);
        expect(html).toContain('Acted');
        expect(html).toContain('To act');
        expect(html).toContain('3 to act');
        const heldHtml = await renderPart('command', inputOf(held()));
        expect(heldHtml).toContain('Held up by Roll Call');
    });

    it('gives every chip its full words as a tooltip, since a long status is cut short to keep the bar still', async () => {
        const chips = buttons(await renderPart('command', inputOf(held(), { hasActed: ['pc2'] })), 'toggleHasActed');
        expect(chips).toHaveLength(4);
        for (const chip of chips) expect(chip).toMatch(/data-tooltip="[^"]+: Held up by Roll Call"/);
        const quietChips = buttons(await render({ hasActed: ['pc2'] }), 'toggleHasActed');
        expect(quietChips.filter((chip) => chip.includes(': To act"'))).toHaveLength(3);
        expect(quietChips.filter((chip) => chip.includes(': Acted"'))).toHaveLength(1);
    });

    it('words a held chip and the card count from the lines the rest of the view uses', async () => {
        const { BlockedBy, Party } = language.PF2EInfiltrator.GmView;
        expect(Party.Status).not.toHaveProperty('held');
        expect(BlockedBy).toBe('Held up by {complications}');
        const shown = [{ subject: { kind: 'preparation' as const }, to: 'everyone' as const }];
        expect(await render({ shown: [...shown, ...shown] })).toContain('2 cards');
    });

    it('has the three New buttons, with the actions the right column used', async () => {
        const html = await render();
        expect(html).toContain('data-action="newEdgePoint" data-poisoned="false"');
        expect(html).toContain('data-action="newEdgePoint" data-poisoned="true"');
        expect(buttons(html, 'newImprovisedCheck')).toHaveLength(1);
    });

    it('says what players see, with the count and Manage', async () => {
        const shown = [{ subject: { kind: 'preparation' as const }, to: 'everyone' as const }];
        const html = await render({ shown });
        expect(html).toContain('Players see');
        expect(html).toContain('1 card');
        expect(html).toContain('data-action="focusItem" data-key="shown"');
    });

    it('opens the Awareness item from the band name', async () => {
        const html = await render();
        expect(buttons(html, 'focusItem').filter((tag) => tag.includes('data-key="awareness"'))).toHaveLength(1);
    });

    it('shows the failure banner with its text', async () => {
        const html = await renderPart('command', inputOf(run(start('quiet-night'), adjustAp('visible', 16))));
        expect(html).toContain('data-banner="failed"');
    });

    it('marks the hidden AP in the meter by a pattern, not colour alone', async () => {
        const html = await renderPart('command', inputOf(run(start('quiet-night'), adjustAp('hidden', 2))));
        expect(html).toContain('gm-meter-hidden');
    });
});
