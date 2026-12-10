import type { LogEvent } from './schema/events';

/**
 * The PC whose turn an event used up, when the event records them. Attempting an obstacle, a complication or an
 * opportunity takes that PC's turn (`core-rules.md` section 1, GM Core pg. 196 to 199,
 * https://2e.aonprd.com/Rules.aspx?ID=3059). An improvised check stands in for an obstacle, so it counts too.
 */
export function actingPc(event: LogEvent): string | undefined {
    switch (event.kind) {
        case 'result':
        case 'complicationResolved':
        case 'opportunityResult':
        case 'improvisedResult':
            return event.pc;
        default:
            return undefined;
    }
}
