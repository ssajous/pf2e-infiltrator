// What each authored result of an element says and does, for the GM's eyes only: under a waiting complication, an
// offered opportunity, an obstacle with results of its own and a preparation activity, and on the log entry of the
// result that was applied. Players are never shown a result's text from here: only the preparation result card
// shows them one, as the projection gives it.
import { resultFor } from '../../../rules/results';
import type { Change, LogEntry } from '../../../rules/reducer/state';
import { type Degree, degreeSchema } from '../../../rules/schema/common';
import type { Design } from '../../../rules/schema/design';
import type { Effect } from '../../../rules/schema/effects';
import { type Worded, worded } from './details';
import type { NameOf } from './names';

interface Authored {
    gmText: string;
    playerText: string;
    effects: Effect[];
}

interface WithResults {
    results: Partial<Record<Degree, Authored>>;
    automaticResult?: Authored;
}

/** One authored result: its degree (none for an automatic result), its two texts and its effects. */
export interface ResultLine {
    degree?: Degree;
    gmText: string;
    playerText: string;
    effects: Worded[];
}

const lineOf = (result: Authored, name: NameOf, degree?: Degree): ResultLine => ({
    ...(degree !== undefined && { degree }),
    gmText: result.gmText,
    playerText: result.playerText,
    effects: result.effects.map((effect) => worded(effect, name)),
});

/** Every result an element's author wrote, by degree in order, then its automatic result. */
export function authoredResults({ results, automaticResult }: WithResults, name: NameOf): ResultLine[] {
    const byDegree = degreeSchema.options.flatMap((degree) => {
        const result = results[degree];
        return result ? [lineOf(result, name, degree)] : [];
    });
    return automaticResult ? [...byDegree, lineOf(automaticResult, name)] : byDegree;
}

/**
 * The result that pressing each degree applies, the plain degree's when a critical one has none (`resultFor`): what
 * each degree button's tooltip says, the same lines the list under the element shows.
 */
export function resultTips({ results }: WithResults, name: NameOf): Partial<Record<Degree, ResultLine>> {
    return Object.fromEntries(
        degreeSchema.options.flatMap((degree) => {
            const result = resultFor(results, degree);
            return result ? [[degree, lineOf(result, name, degree)]] : [];
        }),
    );
}

/** What pressing a degree does, in short, for its button: the IP and AP it brings, and whether more effects follow. */
export interface DegreeEffect {
    ip: number;
    ap: number;
    /** The author's result adds effects of its own, which the button's tooltip words in full. */
    authored: boolean;
}

/** The core result a degree brings on an element, or none for an element with no core result. */
export type CoreResultOf = (degree: Degree) => { ip: number; ap: number } | undefined;

const NO_CORE = { ip: 0, ap: 0 };

/**
 * What each degree button of an element does, in short: its core result (`CORE_RESULTS` on an obstacle,
 * `coreResultOnComplication` on a complication, none on an opportunity), and whether the result its tip words adds
 * effects.
 */
export function degreeEffects(
    core: CoreResultOf,
    tips: Partial<Record<Degree, ResultLine>>,
): Record<Degree, DegreeEffect> {
    return Object.fromEntries(
        degreeSchema.options.map((degree) => [
            degree,
            { ...(core(degree) ?? NO_CORE), authored: (tips[degree]?.effects.length ?? 0) > 0 },
        ]),
    ) as Record<Degree, DegreeEffect>;
}

/** The automatic result's line, for the tooltip of the button that applies it. */
export const automaticTip = ({ automaticResult }: WithResults, name: NameOf): ResultLine | undefined =>
    automaticResult && lineOf(automaticResult, name);

/** The automatic tip as a row field, left off when there is none. */
export const withAutomaticTip = (tip: ResultLine | undefined) => (tip ? { automaticTip: tip } : {});

/** Text without its markup, for a tooltip. */
export const plain = (html: string): string => html.replace(/<[^>]+>/g, '').trim();

/** The element an event's result was applied to, if it has authored results. */
function elementOf(design: Design, event: LogEntry['event']): WithResults | undefined {
    const byId = <Element extends { id: string }>(list: Element[], id: string) => list.find((each) => each.id === id);
    switch (event.kind) {
        case 'result':
            return byId(design.obstacles, event.target) ?? byId(design.complications, event.target);
        case 'complicationResolved':
        case 'complicationGroupResolved':
            return byId(design.complications, event.complication);
        case 'opportunityResult':
            return byId(design.opportunities, event.opportunity);
        case 'preparationResult':
            return byId(design.preparation.activities, event.activity);
        default:
            return undefined;
    }
}

/** The degree a log entry's result was applied at: the event's, or for a group the one its change records. */
function degreeOf({ event, changes }: LogEntry): Degree | undefined {
    if ('degree' in event && event.degree !== undefined) return event.degree;
    const resolved = changes.find(
        (change): change is Extract<Change, { kind: 'complicationResolved' }> => change.kind === 'complicationResolved',
    );
    return resolved?.degree;
}

/**
 * The texts of the result a live log entry applied: by its degree through the rules' fallback, or the automatic
 * result of an element with no check. None for an entry that did nothing, or a result with no text.
 */
export function appliedResultTexts(
    design: Design,
    entry: LogEntry,
): { gmText: string; playerText: string } | undefined {
    if (entry.event.undone || entry.missing || entry.declined) return undefined;
    const element = elementOf(design, entry.event);
    if (!element) return undefined;
    const degree = degreeOf(entry);
    const group = entry.event.kind === 'complicationGroupResolved';
    const result =
        degree !== undefined ? resultFor(element.results, degree) : group ? undefined : element.automaticResult;
    if (!result || (!result.gmText && !result.playerText)) return undefined;
    return { gmText: result.gmText, playerText: result.playerText };
}
