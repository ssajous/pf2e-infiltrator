# Design file import: design

Status: implemented. Date: 2026-12-14. Amends `docs/design/2026-12-09-infiltration-module-design.md`: it removes the
PF2e Subsystems import wherever that document names it (its converter, import dialog and API calls) and adds an import
dialog for the module's own design files. Read that document first; this one only describes what changes.

## 1. Intent

The module has its own design file format (`docs/format.md`, `schemas/design.schema.json`), but the only import in its
interface is the PF2e Subsystems one. That makes the module look tied to another module's format, and importing the
module's own files takes a detour: make an empty journal entry, then use Foundry's Import Data on it. The GM writes
designs outside Foundry and wants to bring them in with one button, into the folder they choose, with no connection to
PF2e Subsystems.

## 2. Goals, non-goals, anti-goals

Goals:

- One **Import Infiltration** button in the Journal sidebar that imports a design file as a new design journal.
- The GM chooses the Journal folder the new journal goes into, or no folder.
- The PF2e Subsystems import is gone: its button, dialog, converter, API calls, strings, styles, tests and fixture.

Non-goals:

- Replacing an existing design. Re-importing a changed file onto a design journal stays with Foundry's Import Data,
  which keeps the journal's id and folder (`docs/format.md`, "Re-importing during a run").
- Creating folders from the dialog. Folders are made in the sidebar.
- Importing several files at once.
- A folder right-click entry ("Import Infiltration Here"). Considered and not chosen, see section 4.

Anti-goals:

- Any remaining mention of PF2e Subsystems in the interface, the API or the user docs.
- A second way of creating design journals. The dialog uses the one existing path.

## 3. Constraints

- Removing `convertSubsystemsExport` and `importSubsystemsExport` from the macro API is a breaking change for macros
  that call them. The PR title carries `!` and a `BREAKING CHANGE:` footer.
- No stored data changes shape, so there is no schema version bump and no migration. Journals already made by the
  Subsystems import keep working: their design page is an ordinary design page and their "Import notes" page is an
  ordinary text page.
- All new strings go in the language file. The dialog must read well in Foundry's light and dark themes.

## 4. Approaches

1. **A dialog opened from the sidebar button and from a folder right-click entry.** The right-click entry would open the
   dialog with that folder preselected. Closest to how Foundry handles "do this in that folder", but two entry points
   for one small feature.
2. **A dialog opened from the sidebar button only (chosen).** One entry point, and the folder is picked from a dropdown
   in the dialog. The user chose this for its simplicity.
3. **No dialog, folder right-click only.** A plain file picker that imports straight into the folder. Smallest build,
   but no paste, and no obvious way to import to the top level.

For the Subsystems import the user chose removal over a single dialog that detects both formats, and over two separate
buttons: the module should be its own thing.

## 5. The design

### 5.1 The button

The Journal sidebar's third module button changes from "Import PF2e Subsystems" to **Import Infiltration**, GMs only,
same place and icon (`src/ui/journal-directory-buttons.ts`).

### 5.2 The dialog

One window, as the old dialog was (a second click brings the open one forward):

```
Import Infiltration
--------------------------------------------------
Paste a design file, or choose it.

Design file (JSON)
[ textarea                                        ]
Or choose the file   [ Choose File ]

Folder   [ No folder            v ]

                                  [ Import ]
--------------------------------------------------
```

- **Source.** Paste the JSON or pick a `.json` file; picking a file fills the textarea. The file size limit of the old
  dialog stays.
- **Folder.** A dropdown of every Journal folder, shown with its full path ("Campaign / Act 2"), sorted as the sidebar
  sorts them, with "No folder" first and selected by default.
- **Import.** Creates one new design journal in the chosen folder, closes the dialog and opens the journal, as Starter
  Design opens its own.

### 5.3 What imports and what does not

The dialog follows Foundry's Import Data, not the stricter API call, so that nothing the GM wrote is lost:

- Text that is not JSON: an error in the dialog, nothing is created.
- JSON with no design page (not a design file): an error in the dialog, nothing is created.
- A design file that breaks the schema: it imports, and its design journal lists where it breaks the schema, exactly as
  after Import Data (`docs/format.md`, "Importing a design").
- The journal's name is the file's `name`.
- A folder deleted while the dialog is open: an error in the dialog, nothing is created. Foundry itself would drop the
  unknown folder without a word and leave the journal at the top level.

The API's `createDesignJournal(design, { name, folder })` keeps its current behaviour, including refusing a file that
does not fit the schema. Underneath, `createDesignJournal` in `src/foundry/design.ts` removes a journal whose design
does not read, so the dialog calls a second, lenient function (`importDesignFile`) that keeps a design which breaks the
schema. Both run the same single stub-and-import step, so there is still one path that creates design journals.

### 5.4 What is removed

- `src/rules/subsystems-import/`, `src/foundry/subsystems-import.ts`, `src/foundry/subsystems-notes.ts`,
  `src/ui/subsystems-import/`, and the dialog's template.
- The API's `convertSubsystemsExport` and `importSubsystemsExport`, their argument schemas, and the API shape test
  entries.
- The `Import.*` strings that only the Subsystems import used, and its CSS.
- `tests/rules/subsystems-import/`, `tests/foundry/subsystems-import.test.ts`,
  `tests/ui/subsystems-import-choice.test.ts` and `tests/rules/fixtures/pf2e-subsystems-export.json`.

### 5.5 Docs

- `docs/format.md`, "Importing a design": the Import Infiltration button becomes the first way described; Import Data
  stays as the way to re-import onto an existing design.
- `README.md`: the setup step points at the button.
- `docs/design/2026-12-09-infiltration-module-design.md`: the Subsystems import is removed where it is listed as a
  feature (the passages comparing this module's choices with PF2e Subsystems as prior art stay).

## 6. Left to the builder

- Whether the new dialog is a rewrite of the old dialog file or a new file, and the file and class names.
- How folder paths are built and sorted, verified against Foundry v14 source.
- Test split: plain logic (reading the pasted text, folder option list) under Vitest, the dialog itself checked live in
  the dev world.

## 7. Verification

The verification gate in `AGENTS.md`, plus a live check in the dev world: import the example design into a nested folder
and into no folder, try text that is not JSON, JSON that is not a design, and a design that breaks the schema, in both
themes.
