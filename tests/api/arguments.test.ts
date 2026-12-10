import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
    API_PROBLEMS,
    addApSchema,
    bandProblem,
    cardArgumentSchema,
    cardProblem,
    designSource,
    eventProblem,
    grantSchema,
    isAlreadyAsAsked,
    isProblem,
    memberProblem,
    parsed,
    reasonProblem,
    OPTIONS,
    designArgumentSchema,
    givenOptions,
    groupProblem,
    resultChoice,
    startOptionProblem,
    timerProblem,
    usersProblem,
} from '../../src/api/arguments';
import { design as designOf } from '../rules/helpers';
import { reduce } from '../../src/rules/reducer';
import { adjustAp, complicationResolved, endRound, logOf, partyOf, start, undo } from '../rules/reducer/helpers';
import { example, party, run } from '../ui/gm-view/helpers';

const language = JSON.parse(readFileSync(new URL('../../public/lang/en.json', import.meta.url), 'utf8'));
const state = run(start('quiet-night'));
const members = party.members;

describe('the arguments of the macro API', () => {
    it('words every problem in the language file', () => {
        expect(API_PROBLEMS.filter((code) => typeof language.PF2EInfiltrator.Api.Error[code] !== 'string')).toEqual([]);
    });

    it('takes AP by pool and amount, or by reason, and says where other arguments go wrong', () => {
        expect(parsed(addApSchema, { pool: 'hidden', amount: -1 })).toEqual({ pool: 'hidden', amount: -1 });
        expect(parsed(addApSchema, { reason: 'fight' })).toEqual({ reason: 'fight' });
        const wrong = parsed(addApSchema, { pool: 'secret', amount: 1 });
        expect(isProblem(wrong) && wrong.code).toBe('badArguments');
        expect(isProblem(parsed(grantSchema, { edgePoint: { name: 'A Key' } }))).toBe(false);
        expect(isProblem(parsed(grantSchema, { libraryId: 'dock-pass', extra: 1 }))).toBe(true);
    });

    it('asks for a start option where the design offers some, and only one it offers', () => {
        expect(startOptionProblem(example, undefined)).toMatchObject({
            code: 'startOptionNeeded',
            data: { options: 'quiet-night, house-on-edge' },
        });
        expect(startOptionProblem(example, 'quiet-night')).toBeUndefined();
        expect(startOptionProblem(example, 'loud-night')).toMatchObject({ code: 'unknownStartOption' });
        expect(startOptionProblem(designOf(), undefined)).toBeUndefined();
    });

    it('refuses ids the design or the run lacks', () => {
        expect(reasonProblem(example, 'fight')).toBeUndefined();
        expect(reasonProblem(example, 'nap')).toMatchObject({ code: 'unknownReason', data: { id: 'nap' } });
        expect(bandProblem(example, 'roused')).toBeUndefined();
        expect(bandProblem(example, 'panic')).toMatchObject({ code: 'unknownBand' });
        expect(eventProblem(state, 'e1')).toBeUndefined();
        expect(eventProblem(state, 'e99')).toMatchObject({ code: 'unknownEvent' });
        expect(memberProblem(members, 'pc1')).toBeUndefined();
        expect(memberProblem(members, undefined)).toBeUndefined();
        expect(memberProblem(members, 'stranger')).toMatchObject({ code: 'notInParty' });
        expect(usersProblem(['u1', 'u2'], ['u2'])).toBeUndefined();
        expect(usersProblem(['u1'], ['gm'])).toMatchObject({ code: 'unknownUser', data: { id: 'gm' } });
    });

    it('shows only a card the run has', () => {
        expect(cardProblem(example, state, party, { kind: 'obstacle', id: 'wharf-door' })).toBeUndefined();
        expect(cardProblem(example, state, party, { kind: 'howItWorks' })).toBeUndefined();
        expect(cardProblem(example, state, party, { kind: 'objective', id: 'reach-the-ledger' })).toMatchObject({
            code: 'noCardFor',
            data: { kind: 'objective', id: 'reach-the-ledger' },
        });
        expect(cardProblem(example, state, party, { kind: 'obstacle', id: 'gone' })).toMatchObject({
            code: 'noCardFor',
        });
    });
});

describe('a result applied through the API', () => {
    it('appends what chat Apply would, for the named PC, with or without an option', () => {
        const group = resultChoice(example, state, members, { target: 'night-clerks', degree: 'success' });
        expect(group).toMatchObject({ kind: 'result', element: 'night-clerks', core: { ip: 1, ap: 0 } });
        const individual = resultChoice(example, state, members, {
            target: 'wharf-door',
            degree: 'success',
            option: 'talk-past',
            pc: 'pc2',
        });
        expect(individual).toMatchObject({ kind: 'result', pc: 'pc2', option: 'talk-past' });
    });

    it('refuses an unknown element or option, a PC outside the party, and a result that needs a PC', () => {
        expect(resultChoice(example, state, members, { target: 'gone', degree: 'success' })).toMatchObject({
            code: 'unknownElement',
        });
        expect(
            resultChoice(example, state, members, { target: 'wharf-door', degree: 'success', option: 'gone' }),
        ).toMatchObject({ code: 'unknownOption', data: { id: 'wharf-door', option: 'gone' } });
        expect(
            resultChoice(example, state, members, { target: 'wharf-door', degree: 'success', pc: 'stranger' }),
        ).toMatchObject({ code: 'notInParty' });
        expect(resultChoice(example, state, members, { target: 'wharf-door', degree: 'success' })).toMatchObject({
            code: 'needsPc',
        });
    });

    it('sends a group-scored complication to the GM view, and refuses a PC who has faced one already', () => {
        const roused = run(start('quiet-night'), adjustAp('visible', 10));
        expect(
            resultChoice(example, roused, members, { target: 'roll-call', degree: 'success', pc: 'pc1' }),
        ).toMatchObject({
            code: 'groupScored',
        });
        const faced = run(
            start('quiet-night'),
            endRound(),
            endRound(),
            endRound(),
            complicationResolved({ complication: 'watch-patrol', degree: 'success', pc: 'pc1' }),
        );
        expect(
            resultChoice(example, faced, members, { target: 'watch-patrol', degree: 'success', pc: 'pc1' }),
        ).toMatchObject({
            code: 'faced',
        });
    });
});

describe('a design given to the API', () => {
    const names = { journal: 'New design', page: 'Design', designPageType: 'pf2e-infiltrator.design' };

    it('as a bare design becomes a journal with one named design page', () => {
        const design = { schemaVersion: 1 };
        expect(designSource(design, names)).toEqual({
            journal: {
                name: 'New design',
                pages: [{ name: 'Design', type: 'pf2e-infiltrator.design', system: design }],
            },
            design,
        });
    });

    it('as an exported journal keeps its names, and names what has none', () => {
        const system = { schemaVersion: 1 };
        const named = designSource(
            { name: 'Mine', pages: [{ name: 'Plan', type: 'pf2e-infiltrator.design', system }] },
            names,
        );
        expect(named).toEqual({
            journal: { name: 'Mine', pages: [{ name: 'Plan', type: 'pf2e-infiltrator.design', system }] },
            design: system,
        });
        const unnamed = designSource({ pages: [{ type: 'pf2e-infiltrator.design', system }] }, names);
        expect(unnamed.journal).toEqual({
            name: 'New design',
            pages: [{ name: 'Design', type: 'pf2e-infiltrator.design', system }],
        });
    });
});

describe('the options of showCard and undo, and the card they name', () => {
    it('take only what they document', () => {
        expect(isProblem(parsed(OPTIONS.show, { users: 'u1' }))).toBe(true);
        // An empty list would show the card to everyone: it is refused, and leaving users out means everyone.
        expect(isProblem(parsed(OPTIONS.show, { users: [] }))).toBe(true);
        expect(parsed(OPTIONS.show, { users: ['u1'] })).toEqual({ users: ['u1'] });
        expect(isProblem(parsed(OPTIONS.undo, { undone: 'yes' }))).toBe(true);
        expect(parsed(OPTIONS.undo, undefined)).toBeUndefined();
    });

    it('refuse a run id passed instead of { run }, and keys a call does not take', () => {
        expect(isProblem(parsed(OPTIONS.run, 'run-journal-id'))).toBe(true);
        expect(isProblem(parsed(OPTIONS.run, { runId: 'x' }))).toBe(true);
        expect(parsed(OPTIONS.run, { run: 'x' })).toEqual({ run: 'x' });
        expect(isProblem(parsed(OPTIONS.begin, { startOption: 'quiet-night', run: 'x', extra: 1 }))).toBe(true);
    });

    it('name an element card by id, and a card of the run without one', () => {
        expect(isProblem(parsed(cardArgumentSchema, { kind: 'obstacle', id: 'wharf-door' }))).toBe(false);
        expect(isProblem(parsed(cardArgumentSchema, { kind: 'obstacle' }))).toBe(true);
        expect(isProblem(parsed(cardArgumentSchema, { kind: 'preparation' }))).toBe(false);
        expect(isProblem(parsed(cardArgumentSchema, { kind: 'preparation', id: 'x' }))).toBe(true);
    });
});

describe('the forms of a result the API applies', () => {
    it('applies the automatic result of an element with no check, and asks for a degree from one with a check', () => {
        const lamps = run(start('quiet-night'), adjustAp('visible', 7));
        expect(resultChoice(example, lamps, members, { target: 'lamps-relit' })).toMatchObject({
            kind: 'complication',
        });
        expect(resultChoice(example, lamps, members, { target: 'lamps-relit' })).not.toHaveProperty('degree');
        expect(resultChoice(example, state, members, { target: 'night-clerks' })).toMatchObject({
            code: 'degreeNeeded',
        });
        // A degree on an element with no check would skip its automatic result and still be recorded.
        expect(resultChoice(example, lamps, members, { target: 'lamps-relit', degree: 'success' })).toMatchObject({
            code: 'noCheck',
        });
    });

    it('scores a group-scored complication by its successes, the rollers being the party unless given', () => {
        expect(groupProblem(example, members, { target: 'roll-call', successes: 3 })).toEqual({ rollers: 4 });
        expect(groupProblem(example, members, { target: 'roll-call', successes: 3, rollers: 2 })).toMatchObject({
            code: 'tooManySuccesses',
        });
        expect(groupProblem(example, [], { target: 'roll-call', successes: 0 })).toMatchObject({ code: 'noRollers' });
        expect(groupProblem(example, members, { target: 'curious-porter', successes: 1 })).toMatchObject({
            code: 'notGroupScored',
        });
    });

    it('takes a design only as an object, so a script mistake is told and not thrown', () => {
        expect(isProblem(parsed(designArgumentSchema, null))).toBe(true);
        expect(isProblem(parsed(designArgumentSchema, 'design'))).toBe(true);
        expect(isProblem(parsed(designArgumentSchema, {}))).toBe(false);
    });
});

describe('the options of the estimate and the import', () => {
    it("take only known keys within the panel's bounds", () => {
        expect(parsed(OPTIONS.estimate, { partySize: 5, level: 3, edgePoints: 1, startOption: 'quiet-night' })).toEqual(
            {
                partySize: 5,
                level: 3,
                edgePoints: 1,
                startOption: 'quiet-night',
            },
        );
        expect(isProblem(parsed(OPTIONS.estimate, { partySize: 0 }))).toBe(true);
        expect(isProblem(parsed(OPTIONS.estimate, { size: 4 }))).toBe(true);
        expect(parsed(OPTIONS.import, { infiltrations: ['a'] })).toEqual({ infiltrations: ['a'] });
        expect(isProblem(parsed(OPTIONS.import, { events: ['a'] }))).toBe(true);
    });
});

describe('an undo already as asked', () => {
    it('is told apart from one to write, so that a no-op is no failure', () => {
        const log = logOf(start('quiet-night'), adjustAp('visible', 1));
        const live = reduce(example, partyOf(), log);
        expect(isAlreadyAsAsked(live, 'e2', false)).toBe(true);
        expect(isAlreadyAsAsked(live, 'e2', true)).toBe(false);
        const undone = reduce(example, partyOf(), undo(log, 'e2'));
        expect(isAlreadyAsAsked(undone, 'e2', true)).toBe(true);
        expect(isAlreadyAsAsked(undone, 'e2', false)).toBe(false);
    });
});

describe('options merged over defaults', () => {
    it('keep a default where the option was passed as undefined', () => {
        const parsedOptions = parsed(OPTIONS.estimate, { partySize: undefined, level: 3 });
        if (isProblem(parsedOptions) || !parsedOptions) expect.fail();
        expect({ partySize: 4, level: 1, ...givenOptions(parsedOptions) }).toEqual({ partySize: 4, level: 3 });
    });
});

describe('a timer started by hand', () => {
    it("must be one of the design's, and idle", () => {
        expect(timerProblem(example, run(start('quiet-night')), 'watch-sergeant')).toBeUndefined();
        expect(timerProblem(example, run(start('quiet-night')), 'nope')).toMatchObject({ code: 'unknownTimer' });
        const roused = run(start('quiet-night'), adjustAp('visible', 10));
        expect(timerProblem(example, roused, 'watch-sergeant')).toMatchObject({ code: 'timerNotIdle' });
    });
});
