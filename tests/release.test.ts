import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
    FIRST_VERSION,
    bumpVersion,
    highestReleaseType,
    latestManifestUrl,
    latestVersion,
    nextVersion,
    releaseManifest,
    releaseTypeOf,
} from '../build/release';

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('releaseTypeOf', () => {
    it.each([
        ['feat: add edge point quick create', 'minor'],
        ['feat(gm-view): add focus mode', 'minor'],
        ['fix: floor AP after undo', 'patch'],
        ['fix(import): keep folder', 'patch'],
        ['perf: cache the card render', 'patch'],
        ['feat!: drop the old import', 'major'],
        ['feat(import)!: import design files (#7)', 'major'],
        ['refactor!: rename the stored flags', 'major'],
    ])('%s releases %s', (message, type) => {
        expect(releaseTypeOf(message)).toBe(type);
    });

    it.each([
        'docs: explain the design format',
        'ci: release on merge',
        'chore: bump dependencies',
        'test: cover the floor',
        'refactor(rules): extract the band math',
        'build: scaffold the module project (#3)',
        'Merge branch main',
        'feat add something without a colon',
    ])('%s releases nothing', (message) => {
        expect(releaseTypeOf(message)).toBeUndefined();
    });

    it('treats a BREAKING CHANGE footer as major', () => {
        expect(releaseTypeOf('fix: store points per run\n\nBREAKING CHANGE: old runs need migrating')).toBe('major');
        expect(releaseTypeOf('feat: new flags\n\nBREAKING-CHANGE: flags moved')).toBe('major');
    });

    it('does not count breaking changes mentioned in prose', () => {
        expect(releaseTypeOf('fix: tidy\n\nThis is not a breaking change: nothing moved.')).toBe('patch');
    });

    it('needs a conventional subject even with a breaking footer', () => {
        expect(releaseTypeOf('Update README\n\nBREAKING CHANGE: none')).toBeUndefined();
    });
});

describe('highestReleaseType', () => {
    it('picks the largest release among the commits', () => {
        expect(highestReleaseType(['fix: a', 'feat: b', 'docs: c'])).toBe('minor');
        expect(highestReleaseType(['fix: a', 'feat!: b'])).toBe('major');
        expect(highestReleaseType(['fix: a', 'perf: b'])).toBe('patch');
    });

    it('is undefined when no commit releases anything', () => {
        expect(highestReleaseType(['docs: a', 'ci: b'])).toBeUndefined();
        expect(highestReleaseType([])).toBeUndefined();
    });
});

describe('latestVersion', () => {
    it('returns the highest release tag by version, not by text', () => {
        expect(latestVersion(['v0.5.0', 'v0.10.0', 'v0.9.3'])).toBe('0.10.0');
    });

    it('ignores tags that are not releases', () => {
        expect(latestVersion(['v0.5.0', 'v9.9.9-beta', 'release-2', '1.0.0', 'vnext'])).toBe('0.5.0');
    });

    it('is undefined without release tags', () => {
        expect(latestVersion([])).toBeUndefined();
        expect(latestVersion(['experiment'])).toBeUndefined();
    });
});

describe('bumpVersion', () => {
    it('resets the lower parts', () => {
        expect(bumpVersion('1.2.3', 'major')).toBe('2.0.0');
        expect(bumpVersion('1.2.3', 'minor')).toBe('1.3.0');
        expect(bumpVersion('1.2.3', 'patch')).toBe('1.2.4');
    });

    it('takes a 0.x version to 1.0.0 on a breaking change', () => {
        expect(bumpVersion('0.5.0', 'major')).toBe('1.0.0');
    });

    it('rejects text that is not a version', () => {
        expect(() => bumpVersion('v1.2', 'patch')).toThrow();
    });
});

describe('nextVersion', () => {
    it('cuts the first release at 0.5.0 whatever the commits say', () => {
        expect(FIRST_VERSION).toBe('0.5.0');
        expect(nextVersion({ latest: undefined, messages: ['ci: release'], manual: false })).toBe('0.5.0');
        expect(nextVersion({ latest: undefined, messages: ['feat!: big'], manual: false })).toBe('0.5.0');
        expect(nextVersion({ latest: undefined, messages: [], manual: true })).toBe('0.5.0');
    });

    it('bumps by the largest change since the last release', () => {
        expect(nextVersion({ latest: '0.5.0', messages: ['fix: a'], manual: false })).toBe('0.5.1');
        expect(nextVersion({ latest: '0.5.1', messages: ['fix: a', 'feat: b'], manual: false })).toBe('0.6.0');
        expect(nextVersion({ latest: '0.6.0', messages: ['feat(x)!: c'], manual: false })).toBe('1.0.0');
    });

    it('releases nothing when no commit calls for it', () => {
        expect(nextVersion({ latest: '0.5.0', messages: ['docs: a', 'ci: b'], manual: false })).toBeUndefined();
    });

    it('releases a patch by hand when there are commits that call for nothing', () => {
        expect(nextVersion({ latest: '0.5.0', messages: ['docs: a'], manual: true })).toBe('0.5.1');
    });

    it('uses the commits by hand when they call for more than a patch', () => {
        expect(nextVersion({ latest: '0.5.0', messages: ['feat: a'], manual: true })).toBe('0.6.0');
    });

    it('releases nothing by hand when nothing was merged since the last release', () => {
        expect(nextVersion({ latest: '0.5.0', messages: [], manual: true })).toBeUndefined();
    });
});

describe('releaseManifest', () => {
    const repository = 'https://github.com/owner/repo';
    const stamped = releaseManifest({ id: 'pf2e-infiltrator', version: '0.0.0', url: repository }, '0.6.1');

    it('sets the version and keeps the other fields', () => {
        expect(stamped.version).toBe('0.6.1');
        expect(stamped.id).toBe('pf2e-infiltrator');
        expect(stamped.url).toBe(repository);
    });

    it('points updates at the latest release manifest', () => {
        expect(stamped.manifest).toBe(`${repository}/releases/latest/download/module.json`);
    });

    it('downloads this release zip', () => {
        expect(stamped.download).toBe(`${repository}/releases/download/v0.6.1/module.zip`);
    });
});

describe('README install link', () => {
    it('is the latest manifest link for the repository the module names', () => {
        const { url } = JSON.parse(read('public/module.json'));
        expect(read('README.md')).toContain(latestManifestUrl(url));
    });
});
