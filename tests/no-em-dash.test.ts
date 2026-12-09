import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
// Written as an escape so this file does not match itself.
const EM_DASH = '\u2014';
const TEXT_EXTENSIONS = new Set(['.ts', '.js', '.json', '.md', '.hbs', '.css', '.yml']);

// Git decides what belongs to the repository, so the guard needs no directory list of its own. Files that are new
// and not yet staged are included, so an em dash is caught before its first commit.
function repositoryFiles(): string[] {
    return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
    })
        .split('\0')
        .filter((path) => path !== '' && existsSync(join(REPO_ROOT, path)));
}

function emDashLocations(path: string): string[] {
    return readFileSync(join(REPO_ROOT, path), 'utf8')
        .split('\n')
        .flatMap((line, index) => (line.includes(EM_DASH) ? [`${path}:${index + 1}`] : []));
}

function findEmDashes(): string[] {
    return repositoryFiles()
        .filter((path) => TEXT_EXTENSIONS.has(extname(path)))
        .flatMap(emDashLocations);
}

it('no em dashes in tracked text', () => {
    expect(findEmDashes()).toEqual([]);
});
