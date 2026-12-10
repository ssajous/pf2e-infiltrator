// `npm run schema`: writes `schemas/design.schema.json` from the rules' schema source. Plain JavaScript, so that it
// runs on any Node the repository supports; Vite loads the TypeScript sources, whose imports have no extensions.
import { writeFileSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';
import { runnerImport } from 'vite';

const { module: paths } = await runnerImport('./build/design-schema.ts');
const { module: design } = await runnerImport('./src/rules/schema/design.ts');
const options = await resolveConfig(paths.DESIGN_SCHEMA_PATH);
const text = await format(JSON.stringify(design.designJsonSchema()), { ...options, parser: 'json' });
writeFileSync(paths.DESIGN_SCHEMA_PATH, text);
