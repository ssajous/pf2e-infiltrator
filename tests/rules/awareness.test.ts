import { describe, expect, it } from 'vitest';
import { thresholdTrack } from '../../src/rules/awareness';
import { design } from './helpers';

describe('thresholdTrack', () => {
    it('is empty without bands', () => {
        expect(thresholdTrack(design().awareness)).toEqual([]);
    });

    it('lists every threshold in order with its band, carrying a DC increase over until the next one is given', () => {
        const { awareness } = design({
            awareness: {
                failAt: 20,
                bands: [
                    { id: 'calm', name: 'Calm', thresholds: [{ id: 'calm-0', from: 0 }] },
                    {
                        id: 'uneasy',
                        name: 'Uneasy',
                        thresholds: [
                            { id: 'uneasy-1', from: 6 },
                            { id: 'uneasy-2', from: 9, dcIncrease: 1 },
                        ],
                    },
                    {
                        id: 'roused',
                        name: 'Roused',
                        thresholds: [
                            { id: 'roused-1', from: 12 },
                            { id: 'roused-2', from: 15, dcIncrease: 2 },
                        ],
                    },
                ],
            },
        });
        expect(thresholdTrack(awareness)).toEqual([
            { id: 'calm-0', band: 'calm', from: 0, dcIncrease: 0 },
            { id: 'uneasy-1', band: 'uneasy', from: 6, dcIncrease: 0 },
            { id: 'uneasy-2', band: 'uneasy', from: 9, dcIncrease: 1 },
            { id: 'roused-1', band: 'roused', from: 12, dcIncrease: 1 },
            { id: 'roused-2', band: 'roused', from: 15, dcIncrease: 2 },
        ]);
    });
});
