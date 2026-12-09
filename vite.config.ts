import { defineConfig } from 'vitest/config';
import { MODULE_ID } from './src/constants.ts';

export default defineConfig({
    publicDir: 'public',
    build: {
        lib: {
            entry: 'src/module.ts',
            formats: ['es'],
            fileName: () => `${MODULE_ID}.js`,
        },
        sourcemap: true,
        emptyOutDir: true,
    },
    test: {
        include: ['tests/**/*.test.ts'],
    },
});
