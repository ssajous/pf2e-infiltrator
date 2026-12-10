import { describe, expect, it } from 'vitest';
import { reduce } from '../../../src/rules/reducer';
import { complicationResolvedEvent, resultEvent } from '../../../src/rules/events';
import { applyChoice, type ApplyInput, checkOf } from '../../../src/ui/chat/apply-model';
import { type Step, endRound, logOf, start, undo } from '../../rules/reducer/helpers';
import { example, party, run } from '../gm-view/helpers';

const input = (extra: Partial<ApplyInput> = {}): ApplyInput => ({
    design: example,
    state: run(start('quiet-night')),
    members: party.members,
    target: { run: 'run1', element: 'strongroom-door', option: 'force-the-hinges' },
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
            needsPc: false,
        });
        expect(applyChoice(input({ degree: 'criticalFailure' }))?.core).toEqual({ ip: 0, ap: 2 });
    });

    it('resolves a complication, and works one with IP like an obstacle', () => {
        const porter = applyChoice(input({ target: { run: 'run1', element: 'curious-porter', option: 'brush-off' } }));
        expect(porter).toMatchObject({ kind: 'complication', name: 'A Curious Porter' });
        expect(porter?.core).toBeUndefined();
        const pick = example.complications.find(({ id }) => id === 'snapped-pick');
        const withIp = applyChoice(
            input({ target: { run: 'run1', element: 'snapped-pick', option: pick!.options[0].id } }),
        );
        expect(withIp).toMatchObject({ kind: 'result', core: { ip: 1, ap: 0 } });
    });

    it('applies an opportunity result', () => {
        expect(
            applyChoice(input({ target: { run: 'run1', element: 'listen-at-the-stair', option: 'listen' } })),
        ).toMatchObject({
            kind: 'opportunity',
            name: 'Listen at the Stair',
        });
    });

    it('shows nothing for an element or option the design does not have', () => {
        expect(applyChoice(input({ target: { run: 'run1', element: 'gone', option: 'x' } }))).toBeUndefined();
        expect(
            applyChoice(input({ target: { run: 'run1', element: 'strongroom-door', option: 'gone' } })),
        ).toBeUndefined();
    });

    it('needs a party member for an individual obstacle, and leaves the PC out for anyone else', () => {
        const wharf = { run: 'run1', element: 'wharf-door', option: 'talk-past' };
        expect(applyChoice(input({ target: wharf, actor: 'stranger' }))).toMatchObject({ needsPc: true });
        expect(applyChoice(input({ target: wharf, actor: 'pc2' }))).toMatchObject({ needsPc: false, pc: 'pc2' });
        expect(applyChoice(input({ actor: 'stranger' }))?.pc).toBeUndefined();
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
        const target = { run: 'run1', element: patrol.id, option: patrol.options[0].id };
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
