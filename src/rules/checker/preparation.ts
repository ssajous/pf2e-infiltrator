import { resultFor } from '../results';
import type { Degree } from '../schema/common';
import type { Design } from '../schema/design';
import { type DesignWarning, warning } from './warnings';

/**
 * Results faked as a degree the activity has no result for. The players are shown the text of the degree a result
 * is faked as, so without that result they would be shown nothing.
 */
export function fakeAsWarnings(design: Design): DesignWarning[] {
    return design.preparation.activities.flatMap(({ id, results }) =>
        (Object.keys(results) as Degree[]).flatMap((degree) => {
            const fakeAs = results[degree]?.fakeAs;
            if (fakeAs === undefined || resultFor(results, fakeAs) !== undefined) return [];
            return [warning('fakeAsWithoutResult', id, { degree, fakeAs })];
        }),
    );
}
