import type { LogEvent } from '../schema/events';
import { whyOpportunityUnavailable } from './opportunities';
import { pcIsOverLimit, whyActivityUnavailable } from './preparation';
import { isWaiting } from './complications';
import type { Replay } from './replay';
import type { RecordedWhile } from './state';
import { obstacleStatus } from './view';

/**
 * What stood against a result when the GM recorded it: a locked or closed obstacle, an unavailable opportunity, an
 * activity whose requirements were unmet, or a preparation limit already used up. The GM is never locked out (spec
 * section 2), so the result still applies; the log says so, read from the run as it was before the event.
 */
export function recordedWhile(replay: Replay, event: LogEvent): RecordedWhile | undefined {
    switch (event.kind) {
        case 'result': {
            const obstacle = replay.obstacles.get(event.target);
            if (!obstacle) return undefined;
            const { status } = obstacleStatus(replay, obstacle);
            return status === 'locked' || status === 'closed' ? status : undefined;
        }
        case 'opportunityResult': {
            const opportunity = replay.opportunities.get(event.opportunity);
            return opportunity && whyOpportunityUnavailable(replay, opportunity) ? 'unavailable' : undefined;
        }
        case 'preparationResult': {
            const activity = replay.activities.get(event.activity);
            if (!activity) return undefined;
            const why = whyActivityUnavailable(replay, activity);
            if (why === 'requirements') return 'requirementsUnmet';
            if (why !== undefined) return 'overLimit';
            return event.pc !== undefined && pcIsOverLimit(replay, event.pc) ? 'overLimit' : undefined;
        }
        case 'complicationResolved':
        case 'complicationGroupResolved':
            return replay.complications.has(event.complication) && !isWaiting(replay, event.complication)
                ? 'notWaiting'
                : undefined;
        default:
            return undefined;
    }
}
