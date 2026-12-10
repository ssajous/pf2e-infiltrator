import { describe, expect, it } from 'vitest';
import { complicationResolvedEvent, opportunityResultEvent, resultEvent } from '../../../src/rules/events';
import { parseRun } from '../../../src/rules/schema/run';

const stamp = { id: 'e1', seq: 1, time: 1000, user: 'gm' };

describe('the chat message a result came from', () => {
    it('is kept on results, complication resolutions and opportunity results', () => {
        const events = [
            resultEvent(stamp, { target: 'gate', degree: 'success', source: 'chat', message: 'msg1' }),
            complicationResolvedEvent(
                { ...stamp, id: 'e2', seq: 2 },
                { complication: 'porter', degree: 'failure', message: 'msg2' },
            ),
            opportunityResultEvent(
                { ...stamp, id: 'e3', seq: 3 },
                { opportunity: 'listen', degree: 'success', message: 'msg3' },
            ),
        ];
        const parsed = parseRun({
            schemaVersion: 1,
            designId: 'd',
            log: Object.fromEntries(events.map((e) => [e.id, e])),
        });
        if (!parsed.ok) expect.fail(JSON.stringify(parsed.errors));
        expect(Object.values(parsed.run.log).map((event) => 'message' in event && event.message)).toEqual([
            'msg1',
            'msg2',
            'msg3',
        ]);
    });

    it('is left out of an event applied from a button', () => {
        expect('message' in resultEvent(stamp, { target: 'gate', degree: 'success' })).toBe(false);
    });
});
