// Release versioning: works out the next semver version from the conventional commits merged since the last release
// tag, and the release links Foundry installs and updates from. Pure functions; `build/release-cli.mjs` does the git and
// file I/O. The rules are documented in the README's Releases section.

export type ReleaseType = 'major' | 'minor' | 'patch';

/** The version of the first release, cut while no version tag exists yet. */
export const FIRST_VERSION = '0.5.0';

/** The version a pull request's dry run builds when its commits would not release anything. */
export const PREVIEW_VERSION = '0.0.0-preview';

export const TAG_PREFIX = 'v';

/** Name of the zip and manifest assets attached to every release. */
export const RELEASE_ASSETS = { manifest: 'module.json', download: 'module.zip' } as const;

const RELEASE_TYPE_ORDER: readonly ReleaseType[] = ['patch', 'minor', 'major'];

const TYPE_RELEASES: Readonly<Record<string, ReleaseType>> = { feat: 'minor', fix: 'patch', perf: 'patch' };

const CONVENTIONAL_SUBJECT = /^(?<type>\w+)(?:\([^)]*\))?(?<breaking>!)?: /;

const BREAKING_FOOTER = /^BREAKING[ -]CHANGE: /m;

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

type Version = readonly [major: number, minor: number, patch: number];

/** The release one commit message calls for, or undefined for types that ship nothing (docs, ci, chore...). */
export function releaseTypeOf(message: string): ReleaseType | undefined {
    const subject = CONVENTIONAL_SUBJECT.exec(message);
    if (!subject?.groups) return undefined;
    if (subject.groups.breaking || BREAKING_FOOTER.test(message)) return 'major';
    return TYPE_RELEASES[subject.groups.type];
}

export function highestReleaseType(messages: readonly string[]): ReleaseType | undefined {
    const ranks = messages.map(releaseTypeOf).map((type) => (type ? RELEASE_TYPE_ORDER.indexOf(type) : -1));
    const highest = Math.max(-1, ...ranks);
    return highest < 0 ? undefined : RELEASE_TYPE_ORDER[highest];
}

function parseVersion(text: string): Version | undefined {
    const match = VERSION.exec(text);
    return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
}

function compareVersions(a: Version, b: Version): number {
    return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** The highest `vX.Y.Z` release tag, without its prefix; other tags are ignored. */
export function latestVersion(tags: readonly string[]): string | undefined {
    const versions = tags
        .filter((tag) => tag.startsWith(TAG_PREFIX))
        .map((tag) => parseVersion(tag.slice(TAG_PREFIX.length)))
        .filter((version): version is Version => version !== undefined);
    const [highest] = versions.sort((a, b) => compareVersions(b, a));
    return highest?.join('.');
}

export function bumpVersion(version: string, type: ReleaseType): string {
    const parsed = parseVersion(version);
    if (!parsed) throw new Error(`Not a release version: ${version}`);
    const [major, minor, patch] = parsed;
    if (type === 'major') return `${major + 1}.0.0`;
    if (type === 'minor') return `${major}.${minor + 1}.0`;
    return `${major}.${minor}.${patch + 1}`;
}

export interface NextVersionInput {
    /** The latest released version, or undefined before the first release. */
    latest: string | undefined;
    /** Messages of the commits since the latest release. */
    messages: readonly string[];
    /** A release someone asked for by hand: it ships a patch even when no commit calls for a release. */
    manual: boolean;
}

/** The version to release next, or undefined when nothing should be released. */
export function nextVersion({ latest, messages, manual }: NextVersionInput): string | undefined {
    if (latest === undefined) return FIRST_VERSION;
    if (messages.length === 0) return undefined;
    const type = highestReleaseType(messages) ?? (manual ? 'patch' : undefined);
    return type && bumpVersion(latest, type);
}

export interface ModuleManifest {
    url: string;
    [field: string]: unknown;
}

/** The link that always serves the newest release's manifest: Foundry's Update Modules checks it. */
export function latestManifestUrl(repositoryUrl: string): string {
    return `${repositoryUrl}/releases/latest/download/${RELEASE_ASSETS.manifest}`;
}

export function releaseAssetUrl(repositoryUrl: string, version: string, asset: string): string {
    return `${repositoryUrl}/releases/download/${TAG_PREFIX}${version}/${asset}`;
}

/** The manifest shipped with a release: its version, the latest link for updates, and this release's zip. */
export function releaseManifest(manifest: ModuleManifest, version: string): ModuleManifest {
    return {
        ...manifest,
        version,
        manifest: latestManifestUrl(manifest.url),
        download: releaseAssetUrl(manifest.url, version, RELEASE_ASSETS.download),
    };
}
