# Design file import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the PF2e Subsystems import with an Import Infiltration dialog that imports the module's own design
files into a chosen Journal folder.

**Architecture:** The converter, its Foundry glue, its dialog and its two API calls are deleted. Journal creation keeps
one stub-and-import step in `src/foundry/design.ts`, with two named callers: the strict one the API uses and a lenient
one for the dialog that keeps a journal whose design breaks the schema. Reading the pasted text and listing folders are
plain functions tested without Foundry; the dialog is a thin ApplicationV2 over them.

**Tech Stack:** TypeScript, Handlebars templates, Foundry VTT v14 ApplicationV2, Vitest.

**Spec:** `docs/design/2026-12-14-design-file-import-design.md`, which amends
`docs/design/2026-12-09-infiltration-module-design.md`.

## Global Constraints

- Foundry VTT v14 and pf2e 8.x; ApplicationV2 and v14 APIs only.
- Every user-facing string is in `public/lang/en.json`, read through Foundry's i18n.
- No em dashes anywhere (`tests/no-em-dash.test.ts`).
- Readable in Foundry's light and dark themes, using Foundry's semantic theme variables.
- No stored data changes shape: no schema version bump, no migration.
- Branch `feat/design-file-import`; the PR title is
  `feat(import)!: import design files and drop the PF2e Subsystems import` with a `BREAKING CHANGE:` footer naming the
  two removed API calls.
- Verification gate on the final state: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`,
  `npm run build`, `git diff --check`, plus the live check of Task 4.

## Review Focus

- Valid JSON that is not an object (`[]`, `null`, `"x"`, `42`), or an object with no `pages` array: an error in the
  dialog, nothing created (Task 2, "refuses JSON that is not a design file").
- A design file with no `name`, or a page with no name: it imports under the default names instead of rejecting (Task 2,
  "names a journal and a page that have none").
- A design that breaks the schema: its journal is kept; a journal with no design page is deleted (Task 2, "keeps a
  journal whose design breaks the schema").
- A folder deleted while the dialog is open: an error in the dialog (`Import.Error.folderGone`, a check before the
  import, since Foundry drops an unknown folder without a word), and anything Foundry throws while creating is worded
  with `Import.Failure.thrown`, not left as an unhandled rejection (Task 3; live check).
- Only Journal folders are offered, in the sidebar's order, with full paths (Task 2, "lists folders in tree order with
  their paths").

---

### Task 1: Remove the PF2e Subsystems import

**Files:**

- Delete: `src/rules/subsystems-import/`, `src/foundry/subsystems-import.ts`, `src/foundry/subsystems-notes.ts`,
  `src/ui/subsystems-import/`, `tests/rules/subsystems-import/`, `tests/foundry/subsystems-import.test.ts`,
  `tests/ui/subsystems-import-choice.test.ts`, `tests/rules/fixtures/pf2e-subsystems-export.json`
- Modify: `src/api/api.ts` (remove `convertSubsystemsExport`, `importSubsystemsExport`, their imports),
  `src/api/arguments.ts` (remove `OPTIONS.import`), `tests/api/shape.test.ts` (remove the two names),
  `src/ui/journal-directory-buttons.ts` (drop the third button until Task 3), `public/lang/en.json` (remove every
  `Import.*` key except `Button`, `Title`, `Intro`, `Paste`, `File`, `Import`, `Error.notJson`, `Error.fileUnreadable`,
  `Error.fileTooLarge`, `Failure.*`), `public/styles/pf2e-infiltrator.css` (remove `.import-event`, `h4.changes-play`
  and the `.import-done` half of the shared selector; keep the textarea and error rules),
  `public/templates/import/dialog.hbs` (left for Task 3 to rewrite)

- [ ] **Step 1:** Delete the files and edit the modified ones as listed.
- [ ] **Step 2:** Run `npm run typecheck && npm run lint && npm test`. Expected: all pass, with no reference left to the
      deleted modules.
- [ ] **Step 3:** Commit: `feat(import)!: remove the PF2e Subsystems import`.

### Task 2: Reading a design file, lenient creation, folder options

**Files:**

- Modify: `src/foundry/journal-export.ts` (receives `designSource` and `DefaultNames`, moved from
  `src/api/arguments.ts`, which imports them back), `src/foundry/design.ts`
- Create: `src/ui/design-import/folders.ts`
- Test: `tests/foundry/journal-export.test.ts`, `tests/foundry/design-create.test.ts`,
  `tests/ui/design-import-folders.test.ts`

**Interfaces (produced):**

```ts
// src/foundry/journal-export.ts (no Foundry globals)
export type DesignFileReading =
  { ok: true; journal: DesignJournalExport } | { ok: false; problem: 'notJson' | 'notDesignFile' };
/** A design file is an exported journal: an object whose `pages` array holds a design page. */
export function readDesignFile(text: string, names: DefaultNames): DesignFileReading;

// src/foundry/design.ts
export type ImportedDesignFile = Exclude<CreatedDesign, { problem: 'invalid' }>;
/** As Foundry's Import Data: a journal whose design breaks the schema is kept; one with no design page is removed. */
export async function importDesignFile(source: DesignJournalExport, folder?: string): Promise<ImportedDesignFile>;
// createDesignJournal keeps its signature and behaviour; both call one private stub-and-import step.

// src/ui/design-import/folders.ts (no Foundry globals)
export interface FolderNode {
  folder: { id: string; name: string } | null;
  children: FolderNode[];
}
export interface FolderOption {
  id: string;
  path: string;
}
/** Every folder of a directory tree (`game.journal.tree`), depth first in the tree's own order, "Parent / Child". */
export function folderOptions(tree: FolderNode): FolderOption[];
```

- [ ] **Step 1: Write the failing tests**
  - `journal-export.test.ts`: "refuses text that is not JSON" (`'{'` gives `notJson`); "refuses JSON that is not a
    design file" (`[]`, `null`, `"x"`, `42`, `{}`, `{ pages: 'x' }`, `{ name: 'A', pages: [{ type: 'text' }] }` each
    give `notDesignFile`); "names a journal and a page that have none" (a file with no `name` and a nameless design page
    reads with the default names passed in); "passes an exported journal on as it is" (`_stats` and `flags` survive).
  - `design-create.test.ts`: "keeps a journal whose design breaks the schema" (`importDesignFile` resolves
    `{ ok: true }` and deletes nothing, where `createDesignJournal` deletes and resolves `invalid`); "removes a journal
    the import left without a design page" (`pageMissing` and `pageRefused`, deleted).
  - `design-import-folders.test.ts`: "lists folders in tree order with their paths" (root with children `B` then `A`,
    `B` holding `C`, gives `B`, `B / C`, `A`); "lists nothing for a tree without folders".
- [ ] **Step 2:** Run the three files. Expected: FAIL, the functions do not exist.
- [ ] **Step 3:** Implement the three interfaces. `readDesignFile` uses `designSource` for the default names.
- [ ] **Step 4:** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(import): read design files and keep imports that break the schema`.

### Task 3: The Import Infiltration dialog

**Files:**

- Create: `src/ui/design-import/dialog.ts` (exports `openDesignImport(): void`)
- Modify: `public/templates/import/dialog.hbs`, `public/lang/en.json`, `public/styles/pf2e-infiltrator.css`,
  `src/ui/journal-directory-buttons.ts`

**Behaviour:**

- One window, id `${MODULE_ID}-design-import`; a second click brings the open one forward.
- Fields: textarea `name=design`, file input (5 MB limit; a chosen file's text fills the textarea), select `name=folder`
  with "No folder" first then `folderOptions(game.journal.tree)`, and an Import button, disabled while an import runs.
- Import: `readDesignFile` with the names `Api.NewDesignName` and `Api.DesignPageName`; then `importDesignFile` with the
  chosen folder inside a `try`. Any failure shows in the dialog's error list (`role="alert"`) and keeps the text and the
  folder choice. Success closes the dialog and opens the journal.
- Strings (`PF2EInfiltrator.Import`): `Button` "Import Infiltration", `Title` "Import Infiltration", `Intro` "Paste an
  infiltration design file, or choose it. It becomes a new design journal.", `Paste` "Design file (JSON)", `File` "Or
  choose the file", `Folder` "Folder", `NoFolder` "No folder", `Import` "Import", `Error.notJson` "This is not JSON.
  Paste the whole design file, or choose it.", `Error.notDesignFile` "This is not a design file: it has no design
  page.", `Error.fileUnreadable` (unchanged), `Error.fileTooLarge` "The file is larger than {megabytes} MB, which no
  design file should be.", `Failure.*` (unchanged).

- [ ] **Step 1:** Write the dialog, template, strings and styles; restore the third sidebar button with
      `run: openDesignImport`.
- [ ] **Step 2:** Run `npm run typecheck && npm run lint && npm test`. Expected: PASS.
- [ ] **Step 3:** Commit: `feat(import): add the Import Infiltration dialog`.

### Task 4: Docs, gate and live check

**Files:**

- Modify: `docs/format.md` ("Importing a design": the button first, Import Data for re-imports), `README.md` (setup
  step), `docs/design/2026-12-09-infiltration-module-design.md` (remove the Subsystems import as a feature; keep the
  prior-art comparisons), `docs/design/2026-12-14-design-file-import-design.md` (status "implemented"; section 5.3 says
  the lenient import is a second caller of the one stub-and-import step, since `createDesignJournal` itself removes a
  design that breaks the schema), `src/api/api.ts` TSDoc where it mentions the import workflow

- [ ] **Step 1:** Edit the docs. `grep -rni subsystems src public README.md docs/format.md` returns nothing.
- [ ] **Step 2:** Run the whole verification gate. Expected: every command exits 0.
- [ ] **Step 3:** Live check in the dev world (`AGENTS.local.md`), light and dark: import
      `examples/example-infiltration.json` into a nested folder and into no folder; text that is not JSON; JSON that is
      not a design file; a design that breaks the schema (kept, journal lists the errors); a folder deleted while the
      dialog is open. Then `stop` and `link` back to the main checkout.
- [ ] **Step 4:** Commit: `docs: describe the Import Infiltration dialog`.
