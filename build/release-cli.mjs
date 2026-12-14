// Release steps for CI (`.github/workflows/ci.yml`). Plain JavaScript like `write-schema.mjs`, loading the TypeScript
// rules in `build/release.ts` through Vite.
//   node build/release-cli.mjs version [--manual] [--preview]   prints the next version, or nothing
//   node build/release-cli.mjs package <version>                stamps dist/module.json and writes the release assets
//                                                           (the manifest and the zip) into release-files/
import { execFileSync } from 'node:child_process';
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { runnerImport } from 'vite';

const { module: release } = await runnerImport('./build/release.ts');

const DIST = 'dist';
const DIST_MANIFEST = `${DIST}/module.json`;
const RELEASE_FILES = 'release-files';
const COMMIT_SEPARATOR = '\u001e';

function git(...args) {
    return execFileSync('git', args, { encoding: 'utf8' });
}

function commitMessagesSince(version) {
    const range = version === undefined ? 'HEAD' : `${release.TAG_PREFIX}${version}..HEAD`;
    return git('log', range, `--format=%B${COMMIT_SEPARATOR}`)
        .split(COMMIT_SEPARATOR)
        .map((message) => message.trim())
        .filter(Boolean);
}

function writeOutput(name, value) {
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

function printVersion(flags) {
    const latest = release.latestVersion(git('tag', '--list', `${release.TAG_PREFIX}*`).split('\n'));
    const messages = commitMessagesSince(latest);
    const next = release.nextVersion({ latest, messages, manual: flags.includes('--manual') });
    const version = next ?? (flags.includes('--preview') ? release.PREVIEW_VERSION : undefined);
    if (version === undefined) return;
    process.stdout.write(`${version}\n`);
    writeOutput('version', version);
    writeOutput('tag', `${release.TAG_PREFIX}${version}`);
}

function stampManifest(version) {
    const manifest = JSON.parse(readFileSync(DIST_MANIFEST, 'utf8'));
    writeFileSync(DIST_MANIFEST, `${JSON.stringify(release.releaseManifest(manifest, version), null, 4)}\n`);
}

/** The release assets, with Foundry's `module.json` at the zip root as its installer expects. */
function writeReleaseFiles() {
    rmSync(RELEASE_FILES, { recursive: true, force: true });
    mkdirSync(RELEASE_FILES);
    copyFileSync(DIST_MANIFEST, `${RELEASE_FILES}/${release.RELEASE_ASSETS.manifest}`);
    const zipPath = resolve(RELEASE_FILES, release.RELEASE_ASSETS.download);
    execFileSync('zip', ['-qr', zipPath, '.'], { cwd: DIST, stdio: 'inherit' });
}

function packageRelease(version) {
    if (!version) throw new Error('package needs a version');
    stampManifest(version);
    writeReleaseFiles();
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'version') printVersion(rest);
else if (command === 'package') packageRelease(rest[0]);
else throw new Error(`Unknown command: ${command ?? '(none)'}. Use "version" or "package".`);
