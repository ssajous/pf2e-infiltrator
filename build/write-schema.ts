// `npm run schema`: writes `schemas/design.schema.json` from the rules' schema source. Vite loads the source, which
// plain Node cannot (its imports have no extensions).
import { writeFileSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';
import { runnerImport } from 'vite';
import { DESIGN_SCHEMA_PATH } from './design-schema.ts';

const { module } = await runnerImport<typeof import('../src/rules/schema/design.ts')>('./src/rules/schema/design.ts');
const options = await resolveConfig(DESIGN_SCHEMA_PATH);
const text = await format(JSON.stringify(module.designJsonSchema()), { ...options, parser: 'json' });
writeFileSync(DESIGN_SCHEMA_PATH, text);
console.log(`wrote ${DESIGN_SCHEMA_PATH}`);
