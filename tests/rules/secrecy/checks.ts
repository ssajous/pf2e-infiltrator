// What a player is shown at one moment of a marked run, and the checks that the rules' own surfaces and the public
// chat cards are both held to.
import type { RunState } from '../../../src/rules/reducer/state';
import type { Design } from '../../../src/rules/schema/design';
import {
    LIBRARY_ID_MARK,
    TELLTALE,
    type Telltale,
    type ViewerName,
    fieldsIn,
    isToldTo,
    markersIn,
    numbersIn,
    withheldFrom,
} from './marked-run';
import { type Row, type Showing, matches, mayCarry, mayShow } from './players-may-see';

/** One thing a player is shown. */
export interface Shown extends Showing {
    surface: string;
    viewer: ViewerName;
    text: string;
    /** The run as it stood when this was shown. */
    state: RunState;
    /** The texts this viewer must not be shown at that moment, whatever their fields. */
    withheld: string[];
}

/** Records what one viewer is shown at one moment of a run. */
export function shownTo(design: Design, state: RunState, viewer: ViewerName) {
    const withheld = withheldFrom(design, state, viewer);
    const told = state.edgePoints.some((held) => isToldTo(held, viewer));
    return (surface: string, output: unknown): Shown => ({
        surface,
        viewer,
        text: JSON.stringify(output) ?? '',
        state,
        withheld,
        told,
        preparing: state.phase === 'preparation',
    });
}

/** A public chat card is the surface named after its kind. */
export const chatSurface = (kind: string): string => `chat ${kind}`;
export const isChat = (surface: string): boolean => surface.startsWith(chatSurface(''));
export const ofTheRules = (surface: string): boolean => !isChat(surface);

const unique = (lines: string[]): string[] => [...new Set(lines)].sort();

/** Every marked field that a surface shows without a row of the table that lets it, as `surface: field`. */
export const leaks = (shown: Shown[]): string[] =>
    unique(
        shown.flatMap((one) =>
            fieldsIn(one.text)
                .filter((field) => !mayShow(one.surface, one, field))
                .map((field) => `${one.surface}: ${field}`),
        ),
    );

const BANDS = 'awareness.bands[]';

/**
 * The surfaces that say something of a band while the run prepares. Hidden Awareness Points from a secret result
 * move the band then, so its name or its text would tell players how the roll went.
 */
export const bandsToldWhilePreparing = (shown: Shown[]): string[] =>
    unique(
        shown
            .filter(({ preparing, text }) => preparing && fieldsIn(text).some((field) => field.startsWith(BANDS)))
            .map(({ surface, viewer }) => `${surface} @${viewer}`),
    );
/** The texts withheld from a viewer at some moment that a surface showed them all the same. */
export const withheldShown = (shown: Shown[]): string[] =>
    unique(
        shown.flatMap(({ surface, viewer, text, withheld }) => {
            const carried = new Set(markersIn(text));
            return withheld.filter((secret) => carried.has(secret)).map((secret) => `${surface} @${viewer}: ${secret}`);
        }),
    );

/** The telltale numbers a surface carries without a row that lets it. */
export const numbersShown = (shown: Shown[]): string[] =>
    unique(
        shown.flatMap(({ surface, text }) =>
            numbersIn(text)
                .filter((number: Telltale) => !mayCarry(surface, number))
                .map((number) => `${surface}: a telltale ${number}`),
        ),
    );

/**
 * The surfaces that print the hidden Awareness Points or the total they are part of, once a telltale amount has
 * made both numbers that nothing else is.
 */
export const hiddenApPrinted = (shown: Shown[]): string[] =>
    unique(
        shown
            .filter(({ state }) => state.ap.hidden > TELLTALE.hiddenAp)
            .filter(({ text, state }) => {
                const numbers = (text.match(/\d+/g) ?? []).map(Number);
                return numbers.includes(state.ap.hidden) || numbers.includes(state.ap.total);
            })
            .map(({ surface }) => surface),
    );

/** The surfaces that carry the id of a library Edge Point, which is the GM's word for it. */
export const libraryIdsShown = (shown: Shown[]): string[] =>
    unique(shown.filter(({ text }) => text.toLowerCase().includes(LIBRARY_ID_MARK)).map(({ surface }) => surface));

/** The fields of some rows that no surface showed: a row the runs never use allows something nobody looked at. */
export function neverShown(shown: Shown[], rows: Row[]): string[] {
    const seen = new Map<string, Set<string>>();
    for (const { surface, text } of shown) {
        const fields = seen.get(surface) ?? new Set<string>();
        for (const field of fieldsIn(text)) fields.add(field);
        seen.set(surface, fields);
    }
    return rows.flatMap(({ on, fields }) =>
        fields
            .filter((pattern) => ![...(seen.get(on) ?? [])].some((field) => matches(pattern, field)))
            .map((pattern) => `${on}: ${pattern}`),
    );
}

/** The rows for the surfaces that `isSurface` picks. */
export const rowsFor = (rows: Row[], isSurface: (surface: string) => boolean): Row[] =>
    rows.filter(({ on }) => isSurface(on));
