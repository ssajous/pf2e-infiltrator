import type { OptionState } from '../../../rules/reducer/state';
import type { CheckOption, DifficultyTag } from '../../../rules/schema/checks';

export interface OptionRow {
    id: string;
    roll: CheckOption['roll'];
    approach: string;
    /** The DC it is rolled against now, with its overrides and, where the design applies it, the DC increase. */
    dc: number;
    difficulty: DifficultyTag;
    closed: boolean;
    /** It has `onSuccess` effects, DC overrides or a condition that closes it. */
    twist: boolean;
}

const hasTwist = (option: CheckOption): boolean =>
    option.onSuccess.length > 0 || option.dcOverrides.length > 0 || option.closedWhen !== undefined;

/** Check options as the GM sees them, with the DCs the state resolved for each. */
export function optionRows(options: CheckOption[], states: Record<string, OptionState>): OptionRow[] {
    return options.map((option) => {
        const { dc, difficulty, closed } = states[option.id];
        return {
            id: option.id,
            roll: option.roll,
            approach: option.approach,
            dc: dc.value,
            difficulty,
            closed,
            twist: hasTwist(option),
        };
    });
}
