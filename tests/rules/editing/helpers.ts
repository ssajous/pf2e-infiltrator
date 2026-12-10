import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { type Edit, type EditResult, applyEdit } from '../../../src/rules/editing';
import { migrateDesign } from '../../../src/rules/migrations';
import { type Design, parseDesign } from '../../../src/rules/schema/design';

const journal = JSON.parse(
    readFileSync(new URL('../../../examples/example-infiltration.json', import.meta.url), 'utf8'),
);

export function exampleDesign(): Design {
    const parsed = parseDesign(migrateDesign(journal.pages[0].system));
    if (!parsed.ok) expect.fail('the example design does not parse');
    return parsed.design;
}

function frozen<Value>(value: Value): Value {
    if (typeof value === 'object' && value !== null) {
        Object.values(value).forEach(frozen);
        Object.freeze(value);
    }
    return value;
}

/** Applies an edit to a design that is frozen all the way down, so an edit that changed its input would throw. */
export const edit = (design: Design, change: Edit): EditResult => applyEdit(frozen(structuredClone(design)), change);

/** A design with the edits made to it one after the other. An edit that is refused fails the test. */
export function edited(design: Design, ...changes: Edit[]): Design {
    return changes.reduce((current, change) => {
        const result = edit(current, change);
        if (!result.ok) expect.fail(`${JSON.stringify(change)} was refused: ${JSON.stringify(result.errors)}`);
        return result.design;
    }, design);
}

export function refusal(design: Design, change: Edit) {
    const result = edit(design, change);
    if (result.ok) expect.fail(`${JSON.stringify(change)} was not refused`);
    return result.errors;
}
