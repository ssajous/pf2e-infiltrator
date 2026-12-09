import { expect } from 'vitest';
import type { ConditionFacts } from '../../src/rules/conditions';
import { DESIGN_SCHEMA_VERSION } from '../../src/rules/migrations';
import { type Design, type DesignInput, parseDesign } from '../../src/rules/schema/design';

type DesignParts = Partial<Omit<DesignInput, 'schemaVersion'>>;
type OptionInput = DesignInput['obstacles'] extends (infer Obstacle)[] | undefined
    ? Obstacle extends { options: (infer Option)[] }
        ? Option
        : never
    : never;

/** The smallest design that parses, with any parts a test cares about laid over it. */
export function designInput(parts: DesignParts = {}): DesignInput {
    return { schemaVersion: DESIGN_SCHEMA_VERSION, awareness: { failAt: 10 }, ...parts };
}

export function design(parts: DesignParts = {}): Design {
    const parsed = parseDesign(designInput(parts));
    if (!parsed.ok) expect.fail(`the test design does not parse: ${JSON.stringify(parsed.errors)}`);
    return parsed.design;
}

/** A check option. `extra` is typed loosely so that tests can also hand the parser what it must reject. */
export function optionInput(id: string, extra: Record<string, unknown> = {}): OptionInput {
    return { id, roll: { kind: 'skill', skill: 'stealth' }, ...extra };
}

/** Two options, the fewest an obstacle may offer without a checker warning. */
export function twoOptions(): OptionInput[] {
    return [optionInput('first'), optionInput('second')];
}

/** A run where the named things are true and everything else is not. */
export function facts(known: Partial<ConditionFacts> = {}): ConditionFacts {
    return {
        flagValue: () => false,
        obstacleOvercome: () => false,
        objectiveComplete: () => false,
        successOnObstacle: () => false,
        successOnOption: () => false,
        totalAp: 0,
        bandReached: () => false,
        thresholdReached: () => false,
        activitySucceeded: () => false,
        round: 1,
        unspentEdgePoints: 0,
        ...known,
    };
}
