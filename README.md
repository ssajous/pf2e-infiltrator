# PF2e Infiltrator

A Foundry VTT v14 module for the Pathfinder Second Edition system that runs the GM Core Infiltration subsystem at the
table: Infiltration Points, Awareness Points (visible and hidden), Edge Points (good and poisoned), obstacles,
complications, opportunities and preparation. Players see cards that show only what their characters would know; the GM
gets one window with every count under manual control, and light automation that never gets in the way.

## Install

In Foundry's setup screen, open **Add-on Modules**, press **Install Module**, and paste this into **Manifest URL**:

```
https://github.com/ssajous/pf2e-infiltrator/releases/latest/download/module.json
```

That installs the newest release, and **Update Modules** finds later ones. To install one particular release instead,
use its own manifest, `https://github.com/ssajous/pf2e-infiltrator/releases/download/v0.5.0/module.json` for 0.5.0;
Update Modules still moves it to the newest release later. Then enable **PF2e Infiltrator** in a pf2e world's Manage
Modules. It needs Foundry VTT 14 and the pf2e system 8.

Foundry downloads releases without signing in to GitHub, so these links work only while the repository is public.

## Releases

Every merge into `main` that ships something cuts a GitHub release on its own, numbered by [semver](https://semver.org)
from the PR title's [conventional commit](https://www.conventionalcommits.org) type:

| PR title                                                                         | Release                |
| -------------------------------------------------------------------------------- | ---------------------- |
| any type with `!` (`feat!:`), or a `BREAKING CHANGE:` line in the PR description | major (0.5.0 to 1.0.0) |
| `feat:`                                                                          | minor (0.5.0 to 0.6.0) |
| `fix:`, `perf:`                                                                  | patch (0.5.0 to 0.5.1) |
| `docs:`, `ci:`, `chore:`, `test:`, and more                                      | none                   |

The first release is 0.5.0. A release counts every commit since the last `vX.Y.Z` tag and takes the largest change.
**Run workflow** on the `ci` workflow in GitHub Actions cuts a release by hand from `main`: a patch when the merges
since the last release call for none. Each release carries `module.json` and `module.zip`; `public/module.json` keeps
version `0.0.0` and no release links, which CI writes into the release copy (`build/release.ts`).

## First run

1. **Get a design.** In the Journal sidebar, press **Starter Infiltration** for a design with the six GM Core
   preparation activities and one placeholder objective, or press **Import Infiltration** to bring in a design file,
   into the folder you choose. How to write a design file is in [`docs/format.md`](docs/format.md).
2. **Start a run.** Open the design journal and press **Start run**. A run journal appears next to the design, becomes
   the active run, and its GM view opens. **Alt+I** opens the active run's GM view at any time.
3. **Show a card.** In the GM view, press **Show to players** on an obstacle, a complication, an opportunity or the
   Preparation tab's cards. Players find the card in the run journal and roll from it; the GM applies their result from
   the chat message.

Players need an assigned character (User Configuration): a card's "your character" lines and the whispers meant for a
PC's players, such as an Edge Point revealed to its holder, go by it.

Settings (Configure Settings, PF2e Infiltrator): chat cards, and what the status strip at the top of each player card
shows: the band, the party's Edge Points, and the visible Awareness Points (off by default). Macros can drive a run
through `game.modules.get('pf2e-infiltrator').api`, documented in [`src/api/api.ts`](src/api/api.ts).

The design behind the module is in [`docs/design/`](docs/design/); the commands and the rules for working on the code
are in `AGENTS.md`.

## Development

- To run from source, build (`npm ci`, then `npm run build`) and copy or link the `dist/` folder into Foundry's
  `Data/modules/` as `pf2e-infiltrator`.
- `npm run dev` builds into `dist/` and keeps watching. It overwrites only the files that change, which is what
  Foundry's hot reload needs: run it, not `npm run build`, while Foundry serves the module from `dist/`. `npm run build`
  empties `dist/` first, which stops Foundry's server from noticing later changes until Foundry is restarted.
- Styles, templates and the language file hot reload in an open world. Script changes need a page reload, and changes to
  `module.json` need Foundry restarted.
- `npm run schema` rewrites `schemas/design.schema.json` from the design schema in `src/rules/schema/`. A test fails
  while the committed file is out of date.
