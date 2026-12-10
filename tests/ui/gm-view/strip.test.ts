import { describe, expect, it } from 'vitest';
import { stripModel } from '../../../src/ui/gm-view/models/strip';
import {
    adjustAp,
    apReason,
    clockPause,
    endRound,
    jump,
    markObjectiveComplete,
    start,
} from '../../rules/reducer/helpers';
import { example, inputOf, run } from './helpers';

const strip = (...steps: Parameters<typeof run>) => stripModel(inputOf(run(...steps)));

describe('stripModel', () => {
    it('shows the round, the clock, both pools, the total, the band and the DC increase', () => {
        const model = strip(start('quiet-night'), adjustAp('visible', 6), adjustAp('hidden', 1), endRound());
        expect(model).toMatchObject({
            round: 2,
            paused: false,
            nextClock: 1,
            ap: { visible: 7, hidden: 1 },
            total: 8,
            failAt: 16,
            band: { name: 'Uneasy' },
            dcIncrease: 1,
        });
    });

    it('shows a paused clock adding nothing', () => {
        expect(strip(start('quiet-night'), clockPause(true))).toMatchObject({ paused: true, nextClock: 0 });
    });

    it('names the band the jump goes to and what it adds, and asks first after a jump this encounter', () => {
        expect(strip(start('quiet-night')).jump).toEqual({
            band: 'uneasy',
            name: 'Uneasy',
            ap: 4,
            needsConfirmation: false,
        });
        expect(strip(start('quiet-night'), jump('uneasy')).jump).toEqual({
            band: 'roused',
            name: 'Roused',
            ap: 6,
            needsConfirmation: true,
        });
    });

    it('offers no jump from the last band', () => {
        expect(strip(start('quiet-night'), adjustAp('visible', 10)).jump).toBeUndefined();
    });

    it('offers no jump when the design does not', () => {
        const design = {
            ...example,
            awareness: { ...example.awareness, jump: { offered: false, oncePerEncounter: false } },
        };
        expect(stripModel({ ...inputOf(run(start('quiet-night'))), design }).jump).toBeUndefined();
    });

    it('lays out the track by band, with where the run stands and the first-time complications by name', () => {
        const { track } = strip(start('quiet-night'), adjustAp('visible', 5));
        expect(track.map(({ name, reached, current }) => ({ name, reached, current }))).toEqual([
            { name: 'Calm', reached: true, current: false },
            { name: 'Uneasy', reached: true, current: true },
            { name: 'Roused', reached: false, current: false },
        ]);
        expect(track[1].thresholds).toEqual([
            { id: 'uneasy-1', from: 4, dcIncrease: 0, reached: true, current: true, firstTime: ['A Curious Porter'] },
            {
                id: 'uneasy-2',
                from: 7,
                dcIncrease: 1,
                reached: false,
                current: false,
                firstTime: ['The Lamps Are Relit'],
            },
        ]);
    });

    it('lists the reason buttons', () => {
        expect(strip(start('quiet-night')).reasons.map(({ id, fight }) => [id, fight])).toEqual([
            ['fight', true],
            ['loud-noise', false],
            ['alarm-bell', false],
        ]);
    });

    it('shows failure with its text, without stopping anything', () => {
        const failed = strip(start('quiet-night'), adjustAp('visible', 16));
        expect(failed.outcome).toEqual({ failed: { gmText: example.awareness.failure.gmText } });
        expect(failed.jump).toBeUndefined();
        expect(strip(start('quiet-night'), apReason('loud-noise')).outcome).toEqual({});
    });

    it('shows success with its text and the success text of the current band', () => {
        const done = strip(
            start('quiet-night'),
            adjustAp('visible', 4),
            markObjectiveComplete('get-inside'),
            markObjectiveComplete('reach-the-ledger'),
        );
        expect(done.outcome).toEqual({
            succeeded: { gmText: example.success.gmText, bandText: example.awareness.bands[1].successText },
        });
    });
});

describe('the round in the strip', () => {
    it('says how long a round is in the fiction, as the design writes it', () => {
        expect(strip(start('quiet-night')).roundLength).toBe('10 minutes');
    });
});

describe('the band in the strip', () => {
    it('carries what the band and the threshold in force mean for the GM', () => {
        const band = strip(start('quiet-night'), adjustAp('visible', 7)).band;
        const uneasy = example.awareness.bands.find(({ id }) => id === 'uneasy')!;
        expect(band).toEqual({
            name: uneasy.name,
            gmText: uneasy.gmText,
            thresholdGmText: uneasy.thresholds.find(({ from }) => from === 7)?.gmText ?? '',
        });
    });
});
