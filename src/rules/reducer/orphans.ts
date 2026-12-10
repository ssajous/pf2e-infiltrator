import type { ElementKind, ElementReference } from '../elements';
import { byKind } from '../kinds';
import type { LogEvent } from '../schema/events';
import type { Replay } from './replay';

const NO_REFERENCES: ElementReference[] = [];
const nothing = (): ElementReference[] => NO_REFERENCES;
const one = (kind: ElementKind, id: string | undefined): ElementReference[] =>
    id === undefined ? NO_REFERENCES : [{ expected: [kind], id }];

/** The design elements each kind of event points at. PCs and held Edge Points are not design elements. */
export const referencesOf = byKind<LogEvent, [], ElementReference[]>({
    start: ({ startOption }) => one('startOption', startOption),
    result: ({ target }) => [{ expected: ['obstacle', 'complication'], id: target }],
    // Like a result, a manual IP change lands on an obstacle, or on a complication that has IP.
    adjustIp: ({ obstacle }) => [{ expected: ['obstacle', 'complication'], id: obstacle }],
    adjustAp: nothing,
    adjustProgress: ({ objective }) => one('objective', objective),
    markPcDone: ({ objective }) => one('objective', objective),
    markObstacleOvercome: ({ obstacle }) => one('obstacle', obstacle),
    markObjectiveComplete: ({ objective }) => one('objective', objective),
    endRound: nothing,
    clockPause: nothing,
    apReason: ({ reason }) => one('reason', reason),
    jump: ({ band }) => one('band', band),
    flagChange: ({ flag }) => one('flag', flag),
    objectiveHidden: ({ objective }) => one('objective', objective),
    applyOptionEffect: ({ target, option }) => [{ expected: ['obstacle'], id: target, option }],
    // A granted Edge Point is a copy, so it outlives the library entry it came from.
    edgePointGrant: nothing,
    edgePointHolder: nothing,
    edgePointSpend: nothing,
    edgePointReveal: nothing,
    complicationTriggered: ({ complication }) => one('complication', complication),
    complicationPc: ({ complication }) => one('complication', complication),
    complicationDismissed: ({ complication }) => one('complication', complication),
    complicationResolved: ({ complication }) => one('complication', complication),
    complicationGroupResolved: ({ complication }) => one('complication', complication),
    opportunityResult: ({ opportunity }) => one('opportunity', opportunity),
    preparationResult: ({ activity }) => one('activity', activity),
    extraDay: ({ extraDay }) => one('extraDay', extraDay),
    timerStart: ({ timer }) => one('timer', timer),
    timerEffectsApplied: ({ timer }) => one('timer', timer),
    timerDismissed: ({ timer }) => one('timer', timer),
    // An improvised check belongs to the log, not the design, so it cannot be lost by importing a design again.
    improvisedCheck: nothing,
    improvisedResult: nothing,
    improvisedCheckRemoved: nothing,
});

/** What makes an event an orphan: the first id it points at that the design no longer has. */
export function missingReference({ ids, isDefined }: Replay, event: LogEvent): ElementReference | undefined {
    const missing = referencesOf(event).find((reference) => !isDefined(reference));
    if (!missing) return undefined;
    // When the element itself is gone, the option it was asked for is beside the point.
    const elementExists = missing.expected.some((kind) => ids[kind].includes(missing.id));
    return elementExists ? missing : { expected: missing.expected, id: missing.id };
}

/**
 * An orphan has no effect, with one exception: a start whose start option is gone still starts the run. The
 * infiltration did begin, whatever became of the option it began with.
 */
export const appliesWithoutIt = (event: LogEvent): boolean => event.kind === 'start';
