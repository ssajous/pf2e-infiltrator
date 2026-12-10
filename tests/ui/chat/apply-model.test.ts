import { describe, expect, it } from 'vitest';
import { reduce } from '../../../src/rules/reducer';
import { complicationResolvedEvent, resultEvent } from '../../../src/rules/events';
import { EVENT_FOR, applyChoice, type ApplyInput, checkOf } from '../../../src/ui/chat/apply-model';
import {
    type Step,
    adjustAp,
    complicationPc,
    complicationResolved,
    endRound,
    logOf,
    start,
    undo,
} from '../../rules/reducer/helpers';
import { example, party, run } from '../gm-view/helpers';

const input = (extra: Partial<ApplyInput> = {}): ApplyInput => ({
    design: example,
    state: run(start('quiet-night')),
    members: party.members,
    target: { element: 'strongroom-door', option: 'force-the-hinges' },
    degree: 'success',
    actor: 'pc1',
    message: 'msg1',
    ...extra,
});

const fromChat =
    (message: string): Step =>
    (stamp) =>
        resultEvent(stamp, {
            target: 'strongroom-door',
            degree: 'success',
            option: 'force-the-hinges',
            source: 'chat',
            message,
        });

describe('applyChoice', () => {
    it('applies a result on an obstacle, naming the option and the PC who rolled', () => {
        expect(applyChoice(input())).toEqual({
            kind: 'result',
            element: 'strongroom-door',
            name: 'The Strongroom Door',
            option: 'force-the-hinges',
            optionName: 'Force the hinges.',
            degree: 'success',
            pc: 'pc1',
            core: { ip: 1, ap: 0 },
            // The option's own effect on a success, worded as the log words it.
            optionEffects: [{ kind: 'ap', details: { amount: 1, pool: 'visible' } }],
        });
        expect(applyChoice(input({ degree: 'failure' }))?.optionEffects).toEqual([]);
        expect(applyChoice(input({ degree: 'criticalFailure' }))?.core).toEqual({ ip: 0, ap: 2 });
    });

    it('resolves a complication, and works one with IP like an obstacle', () => {
        const porter = applyChoice(input({ target: { element: 'curious-porter', option: 'brush-off' } }));
        expect(porter).toMatchObject({ kind: 'complication', name: 'A Curious Porter' });
        expect(porter?.core).toBeUndefined();
        const pick = example.complications.find(({ id }) => id === 'snapped-pick');
        const withIp = applyChoice(input({ target: { element: 'snapped-pick', option: pick!.options[0].id } }));
        expect(withIp).toMatchObject({ kind: 'result', core: { ip: 1, ap: 0 } });
    });

    it('applies an opportunity result', () => {
        expect(applyChoice(input({ target: { element: 'listen-at-the-stair', option: 'listen' } }))).toMatchObject({
            kind: 'opportunity',
            name: 'Listen at the Stair',
        });
    });

    it('applies a preparation result, for whoever rolled', () => {
        const gossip = example.preparation.activities.find(({ id }) => id === 'gossip')!;
        const target = { element: gossip.id, option: gossip.options[0].id };
        expect(applyChoice(input({ state: run(), target }))).toMatchObject({
            kind: 'preparation',
            name: 'Gossip',
            pc: 'pc1',
        });
        expect(applyChoice(input({ state: run(), target }))?.core).toBeUndefined();
        expect(applyChoice(input({ state: run(), target, actor: 'stranger' }))).toMatchObject({ useGmView: 'needsPc' });
        expect(applyChoice(input({ state: run(), target, actor: 'stranger' }))?.pc).toBeUndefined();
    });

    it('applies a result with no option named, as the macro API may, and nothing for an unknown option', () => {
        const noOption = applyChoice(input({ target: { element: 'strongroom-door' }, message: undefined }));
        expect(noOption).toMatchObject({ kind: 'result', element: 'strongroom-door', optionName: '' });
        expect(noOption).not.toHaveProperty('option');
        expect(noOption).not.toHaveProperty('applied');
        const event = EVENT_FOR.result({ id: 'e9', seq: 9, time: 1, user: 'gm' }, noOption!, {});
        expect(event).toMatchObject({ kind: 'result', target: 'strongroom-door', source: 'button' });
        expect(event).not.toHaveProperty('message');
    });

    it('shows nothing for an element or option the design does not have', () => {
        expect(applyChoice(input({ target: { element: 'gone', option: 'x' } }))).toBeUndefined();
        expect(applyChoice(input({ target: { element: 'strongroom-door', option: 'gone' } }))).toBeUndefined();
    });

    it('needs a party member for an individual obstacle, and leaves the PC out for anyone else', () => {
        const wharf = { element: 'wharf-door', option: 'talk-past' };
        expect(applyChoice(input({ target: wharf, actor: 'stranger' }))).toMatchObject({ useGmView: 'needsPc' });
        expect(applyChoice(input({ target: wharf, actor: 'pc2' }))).toMatchObject({ pc: 'pc2' });
        expect(applyChoice(input({ target: wharf, actor: 'pc2' }))?.useGmView).toBeUndefined();
        expect(applyChoice(input({ actor: 'stranger' }))?.pc).toBeUndefined();
    });

    describe('on a complication, by who rolls on it', () => {
        const optionOf = (id: string) =>
            example.complications.find((complication) => complication.id === id)!.options[0].id;
        const on = (element: string, extra: Partial<ApplyInput>) =>
            applyChoice(input({ target: { element, option: optionOf(element) }, ...extra }));
        const triggered = (...steps: Step[]) => reduce(example, party, logOf(start('quiet-night'), ...steps));

        it('one PC: the result is for the PC it falls on, else whoever rolled, else the GM view', () => {
            const fallsOnPc3 = triggered(adjustAp('visible', 4), complicationPc('curious-porter', 'pc3'));
            expect(on('curious-porter', { state: fallsOnPc3, actor: 'pc1' })).toMatchObject({ pc: 'pc3' });
            const nobodyYet = triggered(adjustAp('visible', 4));
            expect(on('curious-porter', { state: nobodyYet, actor: 'pc1' })).toMatchObject({ pc: 'pc1' });
            expect(on('curious-porter', { state: nobodyYet, actor: 'stranger' })).toMatchObject({
                useGmView: 'needsPc',
            });
        });

        it('every PC: the result is for whoever rolled, who must be in the party and not have faced it yet', () => {
            const patrol = triggered(endRound(), endRound(), endRound());
            expect(on('watch-patrol', { state: patrol, actor: 'pc2' })).toMatchObject({ pc: 'pc2' });
            expect(on('watch-patrol', { state: patrol, actor: 'pc2' })?.useGmView).toBeUndefined();
            expect(on('watch-patrol', { state: patrol, actor: 'stranger' })).toMatchObject({ useGmView: 'needsPc' });
            const faced = triggered(
                endRound(),
                endRound(),
                endRound(),
                complicationResolved({ complication: 'watch-patrol', degree: 'success', pc: 'pc2' }),
            );
            expect(on('watch-patrol', { state: faced, actor: 'pc2' })).toMatchObject({ pc: 'pc2', useGmView: 'faced' });
        });

        it('group scored: no single roll resolves it, so it is resolved from the GM view', () => {
            expect(on('roll-call', { actor: 'pc1' })).toMatchObject({ useGmView: 'groupScored' });
            expect(on('roll-call', { actor: 'pc1' })?.pc).toBeUndefined();
        });
    });

    it('is applied while a live event came from the message, and appliable again once it is undone', () => {
        const applied = reduce(example, party, logOf(start('quiet-night'), fromChat('msg1')));
        expect(applyChoice(input({ state: applied }))?.applied).toBe('tookEffect');
        expect(applyChoice(input({ state: applied, message: 'msg2' }))?.applied).toBeUndefined();
        const undone = reduce(example, party, undo(logOf(start('quiet-night'), fromChat('msg1')), 'e2'));
        expect(applyChoice(input({ state: undone }))?.applied).toBeUndefined();
    });

    it('says when the event from the message changed nothing, as the log does', () => {
        const patrol = example.complications.find(({ id }) => id === 'watch-patrol')!;
        const resolve =
            (message: string): Step =>
            (stamp) =>
                complicationResolvedEvent(stamp, { complication: patrol.id, degree: 'success', pc: 'pc1', message });
        const steps = [start('quiet-night'), endRound(), endRound(), endRound(), resolve('first'), resolve('msg1')];
        const declined = reduce(example, party, logOf(...steps));
        const target = { element: patrol.id, option: patrol.options[0].id };
        expect(applyChoice(input({ state: declined, target }))?.applied).toBe('declined');
        const orphan: Step = (stamp) => resultEvent(stamp, { target: 'gone', degree: 'success', message: 'msg1' });
        const orphaned = reduce(example, party, logOf(start('quiet-night'), orphan));
        expect(applyChoice(input({ state: orphaned }))?.applied).toBe('orphaned');
    });
});

describe('checkOf', () => {
    const flags = (context: unknown) => ({ pf2e: { context }, core: {} });

    it('reads the module roll option and the outcome pf2e recorded', () => {
        expect(
            checkOf(flags({ options: ['check:type:skill', 'pf2e-infiltrator:run1:gate:pick'], outcome: 'failure' })),
        ).toEqual({
            target: { run: 'run1', element: 'gate', option: 'pick' },
            degree: 'failure',
        });
    });

    it('ignores a message without the module roll option, without an outcome, or without a check', () => {
        expect(checkOf(flags({ options: ['check:type:skill'], outcome: 'success' }))).toBeUndefined();
        expect(checkOf(flags({ options: ['pf2e-infiltrator:run1:gate:pick'], outcome: null }))).toBeUndefined();
        expect(checkOf({ core: {} })).toBeUndefined();
        expect(checkOf(flags('nonsense'))).toBeUndefined();
    });
});
