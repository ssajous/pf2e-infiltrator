# PF2e Infiltrator

A Foundry VTT v14 module for the Pathfinder Second Edition system that runs the GM Core Infiltration subsystem at the
table. The design is in `docs/design/`; the commands and the rules for working on the code are in `AGENTS.md`.

## Development

- `npm run dev` builds into `dist/` and keeps watching. It overwrites only the files that change, which is what
  Foundry's hot reload needs: run it, not `npm run build`, while Foundry serves the module from `dist/`. `npm run build`
  empties `dist/` first, which stops Foundry's server from noticing later changes until Foundry is restarted.
- Styles, templates and the language file hot reload in an open world. Script changes need a page reload, and changes to
  `module.json` need Foundry restarted.
