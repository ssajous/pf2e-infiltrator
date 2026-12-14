# Release automation implementation plan

**Spec:** `docs/design/2026-12-14-release-automation-design.md`.

## Context

The module has no releases. Installing it means building locally and copying `dist/`. The goal: when a PR squash-merges
into `main`, GitHub Actions works out the next semver version, builds the module and publishes a GitHub release. Each
release has a `module.json` that installs exactly that release in Foundry, and a fixed "latest" link always installs the
newest release. Foundry's Update Modules finds updates through that latest link.

Decisions (from the user):

- Release only for `feat` (minor), `fix` and `perf` (patch), and breaking changes (`!` or `BREAKING CHANGE:` footer,
  major, so the first breaking change after 0.5.0 makes 1.0.0). `docs`, `ci`, `chore`, `test`, `refactor`, `build`,
  `style` and `revert` merges release nothing.
- The first release is **0.5.0**: while no version tag exists, the next run releases 0.5.0 whatever the commit type.
- A pinned install updates to latest later, because every release's `manifest` field is the latest link.
- A manual **Run workflow** button can cut a release on demand.
- The repo stays private for now. Foundry downloads without signing in, so the links won't work in Foundry until the
  repo is public (or this is revisited). Everything else is built now.

Facts checked:

- Squash settings are `PR_TITLE` / `PR_BODY` (`gh api repos/ssajous/pf2e-infiltrator`), so each commit on `main` has the
  PR title as subject and the PR description as body. Breaking is the `!` in the title or a `BREAKING CHANGE:` /
  `BREAKING-CHANGE:` footer line in the description.
- Foundry v14 (`resources/app/dist/packages/installer.mjs`) wants `module.json` at the zip root (one top folder also
  works). `package.mjs` checks for updates by fetching the installed manifest's `manifest` URL, requiring the same `id`
  and comparing `version` with `isNewerVersion`. So `manifest` = latest link and `download` = this version's zip.
- No tags or releases exist yet. Node 22.16 can't run `.ts` directly; `build/write-schema.mjs` shows the pattern (a
  `.mjs` that loads TypeScript through Vite's `runnerImport`).

## Approach

**Git tags (`vX.Y.Z`) are the source of truth for the version.** Nothing is committed back to `main` (AGENTS.md forbids
direct commits). `public/module.json` keeps `"version": "0.0.0"` for dev builds; CI writes the real version and the
release links into `dist/module.json` only. Dev builds keep no `manifest`/`download`, so Update Modules never replaces a
locally linked dev copy.

### Links (derived from one `url` field)

Add `"url": "https://github.com/ssajous/pf2e-infiltrator"` to `public/module.json`. Release stamping derives:

- `manifest`: `${url}/releases/latest/download/module.json` (the latest link, put in the README)
- `download`: `${url}/releases/download/v${version}/module.zip`
- Pinned install link for a version: `${url}/releases/download/v${version}/module.json`

Each release attaches two assets: `module.json` (stamped) and `module.zip` (contents of `dist/` at the zip root).

### Version logic: `build/release.ts` (pure, no git or fs calls)

Small named functions, unit-tested:

- `releaseTypeOf(message)`: `'major' | 'minor' | 'patch' | undefined` from one commit message (subject regex
  `^(\w+)(\([^)]*\))?(!)?: `, plus a `BREAKING CHANGE:`/`BREAKING-CHANGE:` footer line).
- `highestReleaseType(messages)`.
- `latestVersion(tags)`: highest `vX.Y.Z` tag, ignoring anything else.
- `nextVersion({ latest, messages, manual })`: no tag → `0.5.0`; no qualifying commit → `undefined`, unless `manual` and
  there is at least one commit since the tag, which gives a patch; otherwise bump `latest` by the highest type. Bumping
  resets lower parts (1.2.3 + minor = 1.3.0).
- `releaseManifest(manifest, version)`: returns the manifest with `version`, `manifest` and `download` set from `url`.
- `FIRST_VERSION = '0.5.0'` named once here.

All commits since the last tag are scanned, not just the head commit, so a failed or skipped run is caught up by the
next one.

### CLI: `build/release-cli.mjs` (thin, like `write-schema.mjs`)

Loads `build/release.ts` via `runnerImport` and does the I/O:

- `node build/release-cli.mjs version [--manual]`: reads `git tag --list 'v*'` and `git log <tag>..HEAD --format=%B%x1e`
  (whole history when no tag), prints the next version or nothing, and appends `version=` and `tag=` to `$GITHUB_OUTPUT`
  when set.
- `node build/release-cli.mjs package <version>`: rewrites `dist/module.json` through `releaseManifest`, then writes
  `release-files/` with that manifest and the zip, named by `RELEASE_ASSETS`, so the workflow never repeats the names.

### Workflow: `.github/workflows/ci.yml`

- Add `workflow_dispatch:` to the triggers.
- Keep the `verify` job as is.
- Add a `release` job: `needs: verify`; `permissions: contents: write` on this job only;
  `concurrency: { group: release, cancel-in-progress: false }` so two quick merges can't race for one tag.
  - `actions/checkout@v7` with `fetch-depth: 0` (tags and history; without it the job would re-release 0.5.0).
  - setup-node from `.nvmrc`, `npm ci`.
  - `version` step: `node build/release-cli.mjs version` (`--manual` on `workflow_dispatch`).
  - If a version came back: `npm run build`, `node build/release-cli.mjs package <v>`.
  - Publish only on `push` to `main` or `workflow_dispatch` from `main`:
    `gh release create v<v> release-files/* --target "$GITHUB_SHA" --title v<v> --generate-notes` with
    `GH_TOKEN: ${{ github.token }}`. Not a draft or prerelease, so `releases/latest` points at it.
  - On `pull_request`: dry run. Always compute a version (fall back to `PREVIEW_VERSION`, `0.0.0-preview`, when none),
    build, package and upload `release-files/` with `actions/upload-artifact`, without publishing. This checks the whole
    pipeline on the PR itself.

### Docs and tests

- `tests/release.test.ts`: every `releaseTypeOf` case (feat, fix, perf, scoped, `!`, footer, non-release types, prose
  "breaking change" not counted), `latestVersion` ignoring junk tags, `nextVersion` first release = 0.5.0 (including
  `feat!`), major/minor/patch bumps and resets, manual with and without commits, and `releaseManifest` links.
- `tests/manifest.test.ts`: source manifest has `url` and no `manifest`/`download`, and `version` stays `0.0.0`.
- `README.md`: replace "no published release yet" in Install with the latest manifest link (paste into Foundry's Install
  Module, Manifest URL) and the pinned-version link pattern; a short **Releases** section saying the PR title's
  conventional-commit type decides the bump. This is the one home for the release rules.
- `AGENTS.md`, Pull requests section: one line saying the PR title type also sets the release bump, linking to the
  README section.
- Per the design-first rule: `docs/design/2026-12-14-release-automation-design.md` (the decisions above, short) and
  `docs/plans/2026-12-14-release-automation.md` (this file).

### Branch and PR

Rename this worktree's branch to `ci/release-automation` (`git branch -m`). PR title:
`ci: release on merge with semver tags and Foundry manifest links`. Push and open the PR only when the user asks.

## Files

- New: `build/release.ts`, `build/release-cli.mjs`, `tests/release.test.ts`, the design doc and plan doc.
- Changed: `.github/workflows/ci.yml`, `public/module.json` (`url`), `tests/manifest.test.ts`, `README.md`, `AGENTS.md`.
- Reused: `build/write-schema.mjs` pattern (`runnerImport`), `.nvmrc` for setup-node, existing verify job.

## Verification

- Gate: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build`, `git diff --check`,
  reading each exit code.
- Locally: `node build/release-cli.mjs version` in the worktree prints `0.5.0` (no tags);
  `npm run build && node build/release-cli.mjs package 0.5.0`, then inspect `dist/module.json` (version and both links)
  and `unzip -l release-files/module.zip` shows `module.json` at the root.
- `actionlint` on the workflow if available (read-only check).
- On the PR: the `release` job's dry run passes and its artifact has the stamped manifest.

Not verifiable before merge, to state in the PR:

- Publishing itself (runs only on `main`). After merge, press Run workflow once to cut 0.5.0 (or it happens on the first
  merge, since no tag exists), then check the release has both assets.
- Install and Update Modules in Foundry: blocked while the repo is private, because Foundry downloads anonymously. Once
  public: install from the latest link into the local dev Foundry (never the shared server without the user's OK), then
  after a later release check Update Modules offers it.
