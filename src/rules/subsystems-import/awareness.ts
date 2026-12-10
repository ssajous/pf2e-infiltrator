import type { DesignInput } from '../schema/design';
import type { Allocate } from './ids';
import { type Notes, note } from './notes';
import { obstacleIp } from './objectives';
import type { SourceBreakpoint, SourceEvent } from './source';

type AwarenessInput = DesignInput['awareness'];
type BandInput = NonNullable<AwarenessInput['bands']>[number];

// The module's built-in breakpoints keep a translation key under its own root (lang/en.json, "PF2ESubsystems") as
// their description, and translate it when shown.
const TRANSLATION_KEY = /^PF2ESubsystems\.[\w.]+$/;

const START_BAND = 'start';
const THRESHOLD_SUFFIX = 'threshold';

/**
 * The core rule puts failure at about twice the IP the party needs (GM Core pg. 196 to 199, Awareness Points,
 * https://2e.aonprd.com/Rules.aspx?ID=3066, as the pf2e-infiltration skill's core-rules.md records it).
 */
const FAIL_AT_PER_IP = 2;

function noteTranslationKey(text: string, elementId: string | undefined, notes: Notes): void {
    if (TRANSLATION_KEY.test(text)) notes.push(note('translationKey', elementId, { key: text }));
}

/** The IP of every obstacle, an individual one once, as the module totals them (`totalInfiltrationPoints`). */
function eventIp(event: SourceEvent): number {
    return Object.values(event.objectives)
        .flatMap((objective) => Object.values(objective.obstacles))
        .reduce((total, obstacle) => total + obstacleIp(obstacle), 0);
}

interface Failure {
    failAt: number;
    gmText: string;
    tracked: SourceBreakpoint[];
}

/** The source has no failure threshold: its highest breakpoint is taken as one, as its own default track ends. */
function failure(breakpoints: SourceBreakpoint[], ip: number, notes: Notes): Failure {
    const highest = breakpoints.at(-1);
    if (highest && highest.breakpoint > 0) {
        const failAt = highest.breakpoint;
        const dcIncrease = highest.dcIncrease ?? null;
        notes.push(note('failAtFromHighestBreakpoint', undefined, { breakpoint: highest.id, failAt, dcIncrease }));
        noteTranslationKey(highest.description, undefined, notes);
        return { failAt, gmText: highest.description, tracked: breakpoints.slice(0, -1) };
    }
    const failAt = Math.max(FAIL_AT_PER_IP * ip, 1);
    notes.push(note('failAtFromIp', undefined, { failAt, ip }));
    return { failAt, gmText: '', tracked: breakpoints };
}

function band(id: string, from: number, gmText: string, allocate: Allocate, dcIncrease?: number): BandInput {
    const threshold = {
        id: allocate(`${id}-${THRESHOLD_SUFFIX}`),
        from,
        ...(dcIncrease === undefined ? {} : { dcIncrease }),
    };
    return { id, name: String(from), gmText, thresholds: [threshold] };
}

/**
 * One band of one threshold for each breakpoint, in rising order, with a band from 0 below them when the source
 * track starts higher. The module raises DCs by the largest increase among the breakpoints reached
 * (`awarenessDCIncrease`), so each threshold carries the largest increase so far.
 */
function bands(tracked: SourceBreakpoint[], allocate: Allocate, notes: Notes): BandInput[] {
    const list: BandInput[] = [];
    if (tracked[0]?.breakpoint !== 0) {
        list.push(band(allocate(START_BAND), 0, '', allocate));
        notes.push(note('startBandAdded', list[0].id, { band: list[0].id }));
    }
    let largest = 0;
    for (const breakpoint of tracked) {
        largest = Math.max(largest, breakpoint.dcIncrease ?? 0);
        const dcIncrease = breakpoint.dcIncrease === null || breakpoint.dcIncrease === undefined ? undefined : largest;
        const id = allocate(breakpoint.id);
        list.push(band(id, breakpoint.breakpoint, breakpoint.description, allocate, dcIncrease));
        noteTranslationKey(breakpoint.description, id, notes);
    }
    notes.push(note('bandsNamedByAp', undefined, { bands: list.map(({ id }) => id) }));
    const withText = list.filter(({ gmText }) => (gmText ?? '') !== '').map(({ id }) => id);
    if (withText.length > 0) notes.push(note('breakpointTextGmOnly', undefined, { bands: withText }));
    return list;
}

export function awarenessOf(event: SourceEvent, allocate: Allocate, notes: Notes): AwarenessInput {
    const breakpoints = Object.values(event.awarenessPoints.breakpoints).sort(
        (first, second) => first.breakpoint - second.breakpoint,
    );
    const { failAt, gmText, tracked } = failure(breakpoints, eventIp(event), notes);
    return { failAt, failure: { gmText }, bands: bands(tracked, allocate, notes) };
}
