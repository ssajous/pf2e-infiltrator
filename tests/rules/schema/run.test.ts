import { describe, expect, it } from 'vitest';
import { RUN_SCHEMA_VERSION, migrateRun } from '../../../src/rules/migrations';
import { parseRun, runJsonSchema } from '../../../src/rules/schema/run';

const stamp = { id: 'e1', seq: 1, time: 1000, user: 'gm' };
const byResult = (grant: number) => ({ element: 'scout', list: 'result', grant });
const runInput = (log: Record<string, unknown> = {}) => ({ schemaVersion: 2, designId: 'journal1', log });

function parsed(raw: unknown) {
    const result = parseRun(raw);
    if (!result.ok) expect.fail(`the run does not parse: ${JSON.stringify(result.errors)}`);
    return result.run;
}

function errorsOf(raw: unknown) {
    const result = parseRun(raw);
    if (result.ok) expect.fail('expected the run to be rejected');
    return result.errors;
}

describe('parseRun', () => {
    it('fills a new run with defaults', () => {
        expect(parsed({ schemaVersion: 2, designId: 'journal1' })).toEqual({
            schemaVersion: 2,
            designId: 'journal1',
            partyId: null,
            hasActed: [],
            log: {},
        });
    });

    it('keeps the party, who has acted and the log', () => {
        const run = parsed({
            ...runInput({ e1: { ...stamp, kind: 'endRound' } }),
            partyId: 'party1',
            hasActed: ['pc1'],
        });
        expect(run.partyId).toBe('party1');
        expect(run.hasActed).toEqual(['pc1']);
        expect(run.log).toEqual({ e1: { ...stamp, undone: false, kind: 'endRound' } });
    });

    it('parses its own output again without changing it', () => {
        const once = parsed(runInput({ e1: { ...stamp, kind: 'result', target: 'gate', degree: 'success' } }));
        expect(parseRun(once)).toEqual({ ok: true, run: once });
    });

    // One row per event kind of spec section 7. Defaults are given when they differ from what was written.
    it.each<[Record<string, unknown>, Record<string, unknown>?]>([
        [{ kind: 'start' }],
        [{ kind: 'start', startOption: 'quiet' }],
        [{ kind: 'result', target: 'gate', degree: 'criticalFailure' }, { source: 'button' }],
        [{ kind: 'result', target: 'gate', degree: 'success', option: 'pick', pc: 'pc1', source: 'chat' }],
        [{ kind: 'result', target: 'gate', degree: 'success', pc: 'pc1', source: 'chat', message: 'aB3dE6gH9jK2mN5p' }],
        [{ kind: 'adjustIp', obstacle: 'gate', amount: -1 }],
        [{ kind: 'adjustIp', obstacle: 'gate', amount: 1, pc: 'pc1' }],
        [{ kind: 'adjustAp', pool: 'hidden', amount: 2 }],
        [{ kind: 'adjustProgress', objective: 'vault', amount: 1 }],
        [{ kind: 'markPcDone', objective: 'in', pc: 'pc1' }, { marked: true }],
        [{ kind: 'markObstacleOvercome', obstacle: 'gate' }, { marked: true }],
        [{ kind: 'markObjectiveComplete', objective: 'in', marked: false }],
        [{ kind: 'endRound' }],
        [{ kind: 'clockPause', paused: true }],
        [{ kind: 'apReason', reason: 'fight' }],
        [{ kind: 'jump', band: 'roused' }],
        [{ kind: 'flagChange', flag: 'warned', value: true }],
        [{ kind: 'objectiveHidden', objective: 'in', hidden: true }],
        [
            { kind: 'edgePointGrant', edgePoint: { name: 'Pass' }, libraryId: 'pass', holder: 'pc1' },
            { edgePoint: { name: 'Pass', playerText: '', gmTruth: '', kind: 'good' } },
        ],
        [{ kind: 'edgePointHolder', edgePoint: 'e7', holder: 'pc1' }],
        [{ kind: 'edgePointHolder', edgePoint: 'e7-2' }],
        [{ kind: 'edgePointSpend', edgePoint: 'e7' }],
        [{ kind: 'edgePointReveal', edgePoint: 'e7', to: 'holder' }],
        [{ kind: 'applyOptionEffect', target: 'gate', option: 'force' }],
        [{ kind: 'applyOptionEffect', target: 'gate', option: 'force', pc: 'pc1' }],
        [{ kind: 'complicationTriggered', complication: 'dog' }],
        [{ kind: 'complicationTriggered', complication: 'dog', pc: 'pc1' }],
        [{ kind: 'complicationPc', complication: 'dog', pc: 'pc2' }],
        [{ kind: 'complicationDismissed', complication: 'dog', was: 'waiting', triggeredBy: null }],
        [{ kind: 'complicationResolved', complication: 'dog' }],
        [{ kind: 'complicationResolved', complication: 'dog', degree: 'failure', option: 'run', pc: 'pc1' }],
        [{ kind: 'complicationGroupResolved', complication: 'dog', successes: 2, rollers: 4 }],
        [{ kind: 'opportunityResult', opportunity: 'keys', degree: 'success' }],
        [{ kind: 'opportunityResult', opportunity: 'keys' }],
        [{ kind: 'preparationResult', activity: 'scout', degree: 'criticalFailure', option: 'watch', pc: 'pc1' }],
        [{ kind: 'extraDay', extraDay: 'second-day' }],
        [
            {
                kind: 'preparationResult',
                activity: 'scout',
                degree: 'failure',
                granted: [
                    { id: 'e1-1', edgePoint: { name: 'Plan', kind: 'cursed' }, libraryId: 'plan', origin: byResult(0) },
                    { id: 'e1-2', edgePoint: { name: 'Tip' }, origin: byResult(1) },
                ],
            },
            {
                granted: [
                    {
                        id: 'e1-1',
                        edgePoint: { name: 'Plan', playerText: '', gmTruth: '', kind: 'cursed' },
                        libraryId: 'plan',
                        origin: byResult(0),
                    },
                    {
                        id: 'e1-2',
                        edgePoint: { name: 'Tip', playerText: '', gmTruth: '', kind: 'good' },
                        origin: byResult(1),
                    },
                ],
            },
        ],
        [{ kind: 'timerStart', timer: 'bell' }],
        [{ kind: 'timerEffectsApplied', timer: 'bell', was: 'fired', startedBy: 'e1' }],
        [{ kind: 'timerDismissed', timer: 'bell', was: 'running', startedBy: null }],
    ])('accepts the event %j', (event, defaults = {}) => {
        const run = parsed(runInput({ e1: { ...stamp, ...event } }));
        expect(run.log.e1).toEqual({ ...stamp, undone: false, ...event, ...defaults });
    });

    it('reports a missing field of an event with its path', () => {
        expect(errorsOf(runInput({ e1: { ...stamp, kind: 'result', target: 'gate' } }))).toEqual([
            { path: ['log', 'e1', 'degree'], code: 'invalid_value', data: expect.anything() },
        ]);
    });

    it('reports an unknown event kind and a misspelled field', () => {
        const [unknown] = errorsOf(runInput({ e1: { ...stamp, kind: 'explode' } }));
        expect(unknown).toMatchObject({ path: ['log', 'e1', 'kind'], code: 'invalid_union' });
        const [misspelled] = errorsOf(runInput({ e1: { ...stamp, kind: 'endRound', undon: true } }));
        expect(misspelled).toEqual({ path: ['log', 'e1'], code: 'unrecognized_keys', data: { keys: ['undon'] } });
    });

    it('rejects an event filed under a key that is not its id', () => {
        expect(errorsOf(runInput({ e2: { ...stamp, kind: 'endRound' } }))).toEqual([
            { path: ['log', 'e2', 'id'], code: 'custom', data: { params: { expected: 'e2' } } },
        ]);
    });

    // A dot would be read by Foundry as a path, and a hyphen is what separates an event id from the number of an
    // Edge Point it granted.
    it.each(['a.b', 'a-b', 'a:b', 'a b'])('rejects the event id %j, which is not only letters and digits', (id) => {
        const [error] = errorsOf(runInput({ [id]: { ...stamp, id, kind: 'endRound' } }));
        expect(error.path.slice(0, 2)).toEqual(['log', id]);
        expect(JSON.stringify(error)).not.toMatch(/message|Invalid/);
    });

    it('rejects a jump that names no band', () => {
        expect(errorsOf(runInput({ e1: { ...stamp, kind: 'jump' } }))[0].path).toEqual(['log', 'e1', 'band']);
    });

    it.each([
        ['a negative count of successes', -1, 4, 'successes'],
        ['nobody rolling', 0, 0, 'rollers'],
        ['more successes than rollers', 5, 4, 'successes'],
    ])('rejects a group resolution with %s', (_label, successes, rollers, field) => {
        const event = { ...stamp, kind: 'complicationGroupResolved', complication: 'dog', successes, rollers };
        const [error] = errorsOf(runInput({ e1: event }));
        expect(error.path).toEqual(['log', 'e1', field]);
        expect(JSON.stringify(error)).not.toMatch(/message|Invalid/);
    });

    it('accepts a group resolution where everyone succeeded', () => {
        const event = { ...stamp, kind: 'complicationGroupResolved', complication: 'dog', successes: 4, rollers: 4 };
        expect(parseRun(runInput({ e1: event })).ok).toBe(true);
    });

    it('rejects another schema version, a missing design and a value that is no run', () => {
        expect(errorsOf({ ...runInput(), schemaVersion: 3 })[0].path).toEqual(['schemaVersion']);
        expect(errorsOf({ schemaVersion: 2 })[0].path).toEqual(['designId']);
        expect(errorsOf(null)).toEqual([{ path: [], code: 'invalid_type', data: { expected: 'object' } }]);
    });
});

describe('runJsonSchema', () => {
    const schema = runJsonSchema() as {
        required: string[];
        properties: { log: { additionalProperties: { oneOf: { properties: { kind: { const: string } } }[] } } };
    };

    it('requires only what has no default', () => {
        expect(schema.required).toEqual(['schemaVersion', 'designId']);
    });

    it('lists every event kind of spec section 7', () => {
        expect(schema.properties.log.additionalProperties.oneOf.map((event) => event.properties.kind.const)).toEqual([
            'start',
            'result',
            'adjustIp',
            'adjustAp',
            'adjustProgress',
            'markPcDone',
            'markObstacleOvercome',
            'markObjectiveComplete',
            'endRound',
            'clockPause',
            'apReason',
            'jump',
            'flagChange',
            'objectiveHidden',
            'applyOptionEffect',
            'edgePointGrant',
            'edgePointHolder',
            'edgePointSpend',
            'edgePointReveal',
            'complicationTriggered',
            'complicationPc',
            'complicationDismissed',
            'complicationResolved',
            'complicationGroupResolved',
            'opportunityResult',
            'preparationResult',
            'extraDay',
            'timerStart',
            'timerEffectsApplied',
            'timerDismissed',
            'improvisedCheck',
            'improvisedResult',
            'improvisedCheckRemoved',
        ]);
    });
});

describe('migrateRun', () => {
    it('leaves the current version untouched', () => {
        const raw = runInput();
        expect(RUN_SCHEMA_VERSION).toBe(2);
        expect(migrateRun(raw)).toBe(raw);
    });
});
