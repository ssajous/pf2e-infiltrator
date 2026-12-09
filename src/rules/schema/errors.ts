import type { z } from 'zod';

type Issue = z.core.$ZodIssue;

/**
 * Where stored data is wrong: the path to the value, the validator's code for the problem, and that problem's data.
 * For a value that fits none of the shapes it may take, `data.branches` holds each shape's errors, with paths from
 * that value. For a key that is not allowed, `data.keyErrors` holds what is wrong with the key.
 */
export interface SchemaError {
    path: PropertyKey[];
    code: string;
    data: Record<string, unknown>;
}

// Rules code hands back codes and data, and the Foundry layer decides how to word them, so the validator's English
// wording is left out, along with the offending input.
const ISSUE_FIELDS_LEFT_OUT = new Set(['path', 'code', 'message', 'note', 'input', 'errors', 'issues']);

function toSchemaError(issue: Issue): SchemaError {
    const data = Object.fromEntries(Object.entries(issue).filter(([field]) => !ISSUE_FIELDS_LEFT_OUT.has(field)));
    if ('errors' in issue) data.branches = issue.errors.map((branch) => branch.map(toSchemaError));
    if ('issues' in issue) data.keyErrors = issue.issues.map(toSchemaError);
    return { path: issue.path, code: issue.code, data };
}

export function schemaErrors(error: z.ZodError): SchemaError[] {
    return error.issues.map(toSchemaError);
}
