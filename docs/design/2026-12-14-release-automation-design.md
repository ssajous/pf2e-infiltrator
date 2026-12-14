# Release automation: design

Status: implemented. Date: 2026-12-14. The release rules a contributor needs are in the README's Releases section; this
document records why they are what they are.

## 1. Intent

Installing the module meant building it and copying `dist/` by hand. A merged PR should become a GitHub release with no
extra step, installable in Foundry from a manifest link, and Foundry's Update Modules should find each new release.

## 2. Decisions

- **Versions come from PR titles.** `main` changes only by squash merge, and the repository's squash settings use the PR
  title as the commit subject and the PR description as its body, so each commit on `main` is one conventional commit.
  `feat` is minor, `fix` and `perf` are patch, `!` or a `BREAKING CHANGE:` line is major. Other types release nothing,
  since players get nothing new from them.
- **Breaking changes are major from the start**, so the first one after 0.5.0 makes 1.0.0 (the user's choice over the
  0.x convention of bumping minor).
- **The first release is 0.5.0**, cut by the first run that finds no version tag, whatever the commit type.
- **Git tags hold the version.** `AGENTS.md` forbids commits to `main`, so nothing commits a version bump back.
  `public/module.json` stays at `0.0.0`; CI writes the version and links into the released copy only. A dev build has no
  `manifest` field, so Update Modules never replaces a locally linked checkout.
- **Every commit since the last tag counts**, not only the newest, so a failed or skipped run is caught up by the next.
- **A manual run** (`workflow_dispatch`) can cut a release from `main`; it releases a patch when the merges since the
  last release call for none.
- **Every release's `manifest` is the latest link** (`releases/latest/download/module.json`), and `download` is that
  release's own zip. A version's own `module.json` installs exactly that version, and Update Modules then follows the
  latest link (the user's choice, and how most Foundry modules behave).
- **Releases run after `verify`** in the same workflow, so a release is never cut from a commit that fails the gate. On
  pull requests the same job builds the release files as an artifact without publishing them.

## 3. Foundry behaviour relied on

Checked in the Foundry v14 (build 371) server source, `dist/packages/`:

- `installer.mjs` looks for `module.json` at the zip root, falling back to one found deeper and stripping its folder.
  The release zip has `dist/`'s contents at its root.
- `package.mjs` checks for an update by fetching the installed manifest's `manifest` URL, rejecting a different `id`,
  and comparing `version` with `isNewerVersion`.

## 4. Known limit

The repository is private. Foundry downloads manifests and zips without signing in to GitHub, so the links do not work
in Foundry until the repository is public, or the release files move somewhere public.
