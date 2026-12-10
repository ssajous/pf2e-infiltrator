import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Change } from '../../../src/rules/reducer/state';
import type { Effect } from '../../../src/rules/schema/effects';
import { eventSchema } from '../../../src/rules/schema/events';

const language = JSON.parse(readFileSync(new URL('../../../public/lang/en.json', import.meta.url), 'utf8'));
const wordedKinds = (section: string): string[] => Object.keys(language.PF2EInfiltrator.GmView[section]).sort();

/** Every change kind. Typed so that a kind the rules add fails to compile here until it is listed and worded. */
const CHANGE_KINDS: Record<Change['kind'], true> = {
    phase: true,
    round: true,
    clock: true,
    ap: true,
    ip: true,
    offCard: true,
    flag: true,
    pcMarked: true,
    obstacleMarked: true,
    objectiveMarked: true,
    objectiveHidden: true,
    obstacleOvercome: true,
    objectiveComplete: true,
    thresholdReached: true,
    edgePointGranted: true,
    bonusNote: true,
    encounterNote: true,
    timerStarted: true,
    timerFired: true,
    timerCleared: true,
    complicationTriggered: true,
    complicationDismissed: true,
    complicationResolved: true,
    complicationIp: true,
    edgePointHolder: true,
    edgePointSpent: true,
    edgePointRevealed: true,
    extraDayTaken: true,
    complicationPc: true,
};

/** Every effect kind, typed the same way. */
const EFFECT_KINDS: Record<Effect['kind'], true> = {
    ap: true,
    jumpToNextBand: true,
    jumpToBand: true,
    ip: true,
    grantEdgePoint: true,
    startTimer: true,
    triggerComplication: true,
    setFlag: true,
    bonusNote: true,
    encounterNote: true,
};

describe('the GM view words', () => {
    it('every kind of event, and nothing else', () => {
        const kinds: string[] = eventSchema.options.map((option) => option.shape.kind.value);
        expect(wordedKinds('Event')).toEqual(kinds.sort());
    });

    it('every kind of change an event can make, and nothing else', () => {
        expect(wordedKinds('Change')).toEqual(Object.keys(CHANGE_KINDS).sort());
    });

    it('every kind of effect a fired timer can offer, and nothing else', () => {
        expect(wordedKinds('Effect')).toEqual(Object.keys(EFFECT_KINDS).sort());
    });
});
