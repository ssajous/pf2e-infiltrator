// The design's JSON Schema, generated from the one schema source (`src/rules/schema/design.ts`), committed at
// `schemas/design.schema.json` for authors and their tools, and copied into the module build. `npm run schema`
// rewrites it; a test fails while the committed file is out of date.
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

export const DESIGN_SCHEMA_PATH = 'schemas/design.schema.json';

/** Copies the committed schema into the build, at the same path. */
export function copyDesignSchema(): Plugin {
    return {
        name: 'copy-design-schema',
        generateBundle() {
            this.emitFile({ type: 'asset', fileName: DESIGN_SCHEMA_PATH, source: readFileSync(DESIGN_SCHEMA_PATH) });
        },
    };
}
