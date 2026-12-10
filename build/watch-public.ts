import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';

function filesUnder(directory: string): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const path = join(directory, entry.name);
        return entry.isDirectory() ? filesUnder(path) : [path];
    });
}

/**
 * Lets `vite build --watch` feed Foundry's hot reload. Foundry's server watches the module's files and reacts only to
 * chokidar `change` events (`dist/packages/hot-reload.mjs` in Foundry 14.371), while Vite empties the output directory
 * and copies the whole public directory again on every rebuild, and does not watch the public directory at all. In
 * watch mode this plugin keeps the output directory, watches every public file, and overwrites only the file that
 * changed, in place. A plain build is left as Vite makes it.
 */
export function watchPublic(): Plugin {
    let config: ResolvedConfig;
    let outDir = '';
    const changed = new Set<string>();
    let copiedAll = false;

    const copy = (file: string) => {
        const target = join(outDir, relative(config.publicDir, file));
        mkdirSync(dirname(target), { recursive: true });
        copyFileSync(file, target);
    };

    return {
        name: 'pf2e-infiltrator:watch-public',
        apply: (userConfig, { command }) => command === 'build' && Boolean(userConfig.build?.watch),
        config: () => ({ build: { emptyOutDir: false, copyPublicDir: false } }),
        configResolved(resolved) {
            config = resolved;
            outDir = resolve(resolved.root, resolved.build.outDir);
        },
        buildStart() {
            for (const file of filesUnder(config.publicDir)) this.addWatchFile(file);
        },
        watchChange(id) {
            if (id.startsWith(config.publicDir)) changed.add(id);
        },
        writeBundle() {
            // A deleted public file is left in the output: Foundry's server ignores deletions anyway.
            const toCopy = copiedAll ? [...changed].filter((file) => existsSync(file)) : filesUnder(config.publicDir);
            changed.clear();
            copiedAll = true;
            toCopy.forEach(copy);
        },
    };
}
