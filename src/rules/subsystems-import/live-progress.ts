import { type Notes, note } from './notes';
import type { SourceEvent } from './source';

const sum = (numbers: number[]): number => numbers.reduce((total, number) => total + number, 0);

/** IP recorded on obstacles, PC by PC on individual ones, and on complications. */
function infiltrationPoints(event: SourceEvent): number {
    const obstacles = Object.values(event.objectives).flatMap((objective) => Object.values(objective.obstacles));
    return sum([
        ...obstacles.map(({ infiltrationPoints }) => infiltrationPoints?.current ?? 0),
        ...obstacles.flatMap(({ infiltrationPointData }) => Object.values(infiltrationPointData).map((ip) => ip ?? 0)),
        ...Object.values(event.complications).map(({ infiltrationPoints }) => infiltrationPoints?.current ?? 0),
    ]);
}

/** Results recorded: a complication's chosen outcome, and each outcome counted on an activity. */
function outcomes(event: SourceEvent): number {
    const complications = Object.values(event.complications).filter(({ resultsOutcome }) => resultsOutcome).length;
    const activities = Object.values(event.preparations.activities).flatMap(({ results }) =>
        Object.values(results).map((result) => result?.nrOutcomes ?? 0),
    );
    return complications + sum(activities);
}

/**
 * The export is the module's whole event, so it carries the run as far as it went. The design holds none of it; a
 * note says how much there was, so the GM knows to carry it over by hand.
 */
export function noteLiveProgress(event: SourceEvent, notes: Notes): void {
    const progress = {
        started: event.started,
        awarenessPoints: event.awarenessPoints.current,
        hiddenAwarenessPoints: event.awarenessPoints.hidden,
        infiltrationPoints: infiltrationPoints(event),
        outcomes: outcomes(event),
        edgePoints: Object.keys(event.edgePoints).length,
    };
    const { started, ...counts } = progress;
    if (started || Object.values(counts).some((count) => count !== 0))
        notes.push(note('liveProgressIgnored', undefined, progress));
}
