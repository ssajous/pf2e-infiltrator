import { evaluateCondition } from '../conditions';
import { resolveDc, resolveDifficulty } from '../dc';
import type { CheckOption } from '../schema/checks';
import type { Condition } from '../schema/conditions';
import type { Replay } from './replay';
import type { OptionState } from './state';

/** Whether a condition is written and holds. */
export const holds = (replay: Replay, condition: Condition | undefined): boolean =>
    condition !== undefined && evaluateCondition(condition, replay.facts);

/** Each option as it stands now, by id. `dcIncrease` is what the design adds to this kind of check, if anything. */
export function optionStates(replay: Replay, options: CheckOption[], dcIncrease: number): Record<string, OptionState> {
    const { facts, party } = replay;
    return Object.fromEntries(
        options.map((option) => [
            option.id,
            {
                dc: resolveDc(option, party, { facts, dcIncrease }),
                difficulty: resolveDifficulty(option, party, facts),
                closed: holds(replay, option.closedWhen),
            },
        ]),
    );
}
