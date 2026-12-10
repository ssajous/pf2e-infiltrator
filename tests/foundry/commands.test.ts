import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventStamp, LogEvent } from '../../src/rules/schema/events';

const built: LogEvent[] = [];
const stamp: EventStamp = { id: 'e9', seq: 9, time: 0, user: 'gm1' };

vi.mock('../../src/foundry/run-store', () => ({
    appendEvent: async (_page: unknown, build: (stamp: EventStamp) => LogEvent) => {
        built.push(build(stamp));
        return stamp.id;
    },
}));

const { dismissComplication, dismissTimer } = await import('../../src/foundry/commands');
const page = {} as foundry.documents.JournalEntryPage;

describe('dismissals name the state the GM saw', () => {
    beforeEach(() => {
        built.length = 0;
    });

    it('cancels a timer seen running, and dismisses one seen fired', async () => {
        await dismissTimer(page, 'ledger-moved', { status: 'running', startedBy: 'e3' });
        await dismissTimer(page, 'ledger-moved', { status: 'fired', startedBy: null });
        expect(built.map((event) => event.kind === 'timerDismissed' && event.was)).toEqual(['running', 'fired']);
    });

    it("names the complication's trigger, or null for one waiting since the run opened", async () => {
        await dismissComplication(page, 'curious-porter', { active: true, triggeredBy: 'e4' });
        await dismissComplication(page, 'curious-porter', { active: true, triggeredBy: null });
        expect(built.map((event) => event.kind === 'complicationDismissed' && event.triggeredBy)).toEqual(['e4', null]);
    });
});
