import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
    globalIgnores(['dist', 'coverage', 'node_modules', '.claude', '.superpowers']),
    js.configs.recommended,
    tseslint.configs.recommended,
    {
        // Leaving a field out with a rest pattern (`const { id, ...rest } = entry`) names the field it drops.
        rules: { '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }] },
    },
    prettier,
);
