import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Just enough of an element for the Apply control: a message id, and the controls inside it. */
function drawnMessage(id: string) {
    const controls = [{ removed: false, remove: () => (controls[0].removed = true) }];
    return { dataset: { messageId: id }, controls, querySelectorAll: () => controls };
}

const checkFlags = (run: string) => ({
    pf2e: { context: { options: [`pf2e-infiltrator:${run}:gate:pick`], outcome: 'success' } },
});

describe('refreshChecksOf', () => {
    let refreshChecksOf: typeof import('../../../src/ui/chat/apply-button').refreshChecksOf;
    const updateMessage = vi.fn();
    const journalGet = vi.fn(() => undefined);
    const ofRun1 = drawnMessage('m1');
    const ofRun2 = drawnMessage('m2');

    beforeEach(async () => {
        vi.stubGlobal('document', { querySelectorAll: () => [ofRun1, ofRun2] });
        vi.stubGlobal('foundry', { abstract: { TypeDataModel: class {} }, data: { fields: {} } });
        vi.stubGlobal('game', {
            user: { isGM: true },
            journal: { get: journalGet },
            messages: {
                get: (id: string) => ({ id, flags: checkFlags(id === 'm1' ? 'run1' : 'run2'), speaker: {} }),
            },
        });
        vi.stubGlobal('ui', { chat: { updateMessage } });
        vi.resetModules();
        ({ refreshChecksOf } = await import('../../../src/ui/chat/apply-button'));
    });
    afterEach(() => vi.unstubAllGlobals());

    it('redraws in place only the drawn messages of the run, reading the run once, and never re-renders a message', () => {
        refreshChecksOf('run1');
        expect(ofRun1.controls[0].removed).toBe(true);
        expect(ofRun2.controls[0].removed).toBe(false);
        expect(journalGet).toHaveBeenCalledTimes(1);
        expect(updateMessage).not.toHaveBeenCalled();
    });
});
