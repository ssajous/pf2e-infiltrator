import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
// Written as an escape so this file does not match itself.
const EM_DASH = '\u2014';
const CHECKED_DIRECTORIES = ['src', 'public', 'tests', 'docs'];
const CHECKED_ROOT_FILES = ['AGENTS.md', 'CLAUDE.md', 'package.json'];
const TEXT_EXTENSIONS = new Set(['.ts', '.js', '.json', '.md', '.hbs', '.css', '.yml']);

function textFilesUnder(directory: string): string[] {
    return readdirSync(join(REPO_ROOT, directory), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && TEXT_EXTENSIONS.has(extname(entry.name)))
        .map((entry) => relative(REPO_ROOT, join(entry.parentPath, entry.name)));
}

function emDashLocations(path: string): string[] {
    return readFileSync(join(REPO_ROOT, path), 'utf8')
        .split('\n')
        .flatMap((line, index) => (line.includes(EM_DASH) ? [`${path}:${index + 1}`] : []));
}

function findEmDashes(): string[] {
    return [...CHECKED_DIRECTORIES.flatMap(textFilesUnder), ...CHECKED_ROOT_FILES].flatMap(emDashLocations);
}

it('no em dashes in tracked text', () => {
    expect(findEmDashes()).toEqual([]);
});
