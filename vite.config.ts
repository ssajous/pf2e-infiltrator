import { defineConfig } from 'vitest/config';
import { copyDesignSchema } from './build/design-schema.ts';
import { watchPublic } from './build/watch-public.ts';
import { MODULE_ID } from './src/constants.ts';

export default defineConfig({
    publicDir: 'public',
    plugins: [watchPublic(), copyDesignSchema()],
    build: {
        lib: {
            entry: 'src/module.ts',
            formats: ['es'],
            fileName: () => `${MODULE_ID}.js`,
        },
        sourcemap: true,
        emptyOutDir: true,
        rolldownOptions: {
            // Foundry registers a sheet under its class name (`client/applications/apps/document-sheet-config.mjs`).
            output: { keepNames: true },
        },
    },
    test: {
        include: ['tests/**/*.test.ts'],
    },
});
