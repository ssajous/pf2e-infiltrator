import { describe, expect, it } from 'vitest';
import type { ObstacleState, OpportunityState, RecordedWhile } from '../../../src/rules/reducer/state';
import type { Complication } from '../../../src/rules/schema/complications';
import type { Objective } from '../../../src/rules/schema/objectives';
import type { Opportunity } from '../../../src/rules/schema/opportunities';
import { language } from '../language-stub';

const gmView = language.PF2EInfiltrator.GmView;

// The templates build these keys with `concat`, so nothing else checks them. Each list is typed over the rules'
// own values: a value the rules add fails to compile here until it is listed, and then until it is worded.
const STATUS: Record<ObstacleState['status'], true> = { locked: true, open: true, overcome: true, closed: true };
const UNAVAILABLE: Record<NonNullable<OpportunityState['unavailable']>, true> = {
    used: true,
    succeeded: true,
    noFight: true,
    requirements: true,
};
const ROLLERS: Record<Complication['rollers']['kind'], true> = { onePc: true, everyPc: true, groupScored: true };
const AVAILABILITY: Record<Opportunity['availability'], true> = {
    once: true,
    repeatable: true,
    untilSuccess: true,
    oncePerFight: true,
};
const UNIT: Record<Objective['completion']['kind'], true> = {
    allObstacles: true,
    ipTarget: true,
    pickN: true,
    eachPcAnyOne: true,
};
const RECORDED_WHILE: Record<RecordedWhile, true> = {
    locked: true,
    closed: true,
    unavailable: true,
    requirementsUnmet: true,
    overLimit: true,
    notWaiting: true,
};
const PICK_PC: Record<Exclude<Complication['rollers']['kind'], 'groupScored'>, true> = { onePc: true, everyPc: true };

describe('keys the GM view templates build', () => {
    it('GmView.Log.RecordedWhile has a line for every value', () => {
        expect(Object.keys(gmView.Log.RecordedWhile).sort()).toEqual(Object.keys(RECORDED_WHILE).sort());
    });

    it.each([
        ['Status', STATUS],
        ['Unavailable', UNAVAILABLE],
        ['Rollers', ROLLERS],
        ['Availability', AVAILABILITY],
        ['Unit', UNIT],
        ['PickPc', PICK_PC],
    ])('GmView.%s has a line for every value', (section, values) => {
        expect(Object.keys(gmView[section]).sort()).toEqual(Object.keys(values).sort());
    });
});
