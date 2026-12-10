import { describe, expect, it, vi } from 'vitest';
import { designView } from '../../../src/ui/editor/models/design-view';

describe('designView', () => {
    it('reads the design for a GM', () => {
        expect(designView(true, () => ({ summary: ['Obstacles: 5'] }))).toEqual({
            gmOnly: false,
            summary: ['Obstacles: 5'],
        });
    });

    it('reads nothing of the design for anyone else, who gets only the notice', () => {
        const content = vi.fn(() => ({ summary: ['Obstacles: 5'] }));
        expect(designView(false, content)).toEqual({ gmOnly: true });
        expect(content).not.toHaveBeenCalled();
    });
});
