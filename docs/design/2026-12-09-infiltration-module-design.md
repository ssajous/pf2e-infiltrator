# pf2e-infiltrator: module design

Status: draft for approval. Date: 2026-12-09.

Rules sources used in this document (never restated from memory):

- GM Core pg. 196 to 199, Infiltration, via Archives of Nethys: overview (https://2e.aonprd.com/Rules.aspx?ID=3059),
  Objectives (ID=3061), Obstacles (ID=3062), Awareness Points (ID=3066), Complications (ID=3067), Opportunities
  (ID=3068), PC Preparations (ID=3069), Edge Points (ID=3070), Preparation Activities (ID=3071).
- GM Core Difficulty Classes (https://2e.aonprd.com/Rules.aspx?ID=2627): the level-based DC table and DC adjustments.
- The `pf2e-infiltration` skill references (`core-rules.md`, `dc-guide.md`) and the `pf2e-compendium` MCP.

Platform facts marked "verified" were read in the Foundry VTT 14.371 and pf2e 8.7.0 source.

## 1. Intent

A GM runs a PF2e infiltration at the table without tracking anything on paper. The existing PF2e Subsystems module
covers infiltration, but it shows players the whole infiltration page and makes the GM's bookkeeping slow. This module:

1. shows players only cards the GM has revealed, never the infiltration as a whole;
2. gives the GM one-click control of every count, with a log that can undo anything;
3. treats Edge Points as first-class, including secretly poisoned ones, created in seconds;
4. adds a little automation on top, which the GM can always ignore.

The priorities are in that order. Automation is the lowest, and manual control must work without it.

## 2. Goals, non-goals, anti-goals

**Goals**

- Run a complete infiltration (preparation, objectives, obstacles, Awareness Points, complications, opportunities, Edge
  Points, timers, failure) from one GM window.
- Keep the authored design separate from the live run, so a design can be re-imported between sessions without losing
  progress and a run can be reset without touching the design.
- Author designs as JSON generated outside Foundry and imported with Foundry's own `importFromJSON`.
- Let the GM improvise at the table: on-the-fly Edge Points and off-card point changes, without authoring anything.
- Acceptance: a reference infiltration (a private campaign design, kept outside this repository) runs end to end. It
  exercises a pick-one individual objective, a pooled objective with gated obstacles and a loud option, an obstacle that
  a prop auto-completes with a band jump, AP bands split into thresholds with first-time complications, +1 and +2 DC
  increases, the band floor, two band-started timers, a 10 minute round clock, a group-scored complication, a
  complication with no check, opportunities that reduce AP, secret and fake and cursed Edge Points from preparation,
  earlier-scene Edge Point grants, on-the-fly Edge Points, and a starting AP chosen from start options.

**Non-goals (for now)**

- Chases, research and influence. Starfinder. Languages other than English.
- A full in-Foundry editor in the first phase (it is phase 3).
- Fully automatic application of roll results.

**Anti-goals (these make the module a failure even if it works)**

- The GM needs paper, or a count is more than one click away.
- A secret (hidden AP, an Edge Point's truth, a DC, GM text) appears in any player-facing window.
- Automation that blocks or fights manual control.
- Working against how Foundry or pf2e normally behave. When a native mechanism exists, use it.
- Rules text copied from the books. Link to compendium entries instead.

## 3. Constraints

- Foundry VTT v14 only, pf2e 8.x only. ApplicationV2 and v14 APIs. No v13 compatibility code.
- TypeScript, Vite, Vitest, ESLint, Prettier. Rules logic is plain TypeScript with no Foundry or pf2e globals.
- All user-facing strings in the language file. No em dashes anywhere. Readable in light and dark themes.
- Stored data is versioned, and a shape change ships a migration and tests in the same PR.
- **Secrecy is screen-level (decided).** Foundry sends every world document, setting and chat message to every client
  regardless of ownership (verified: the server builds the world payload with no per-user filter and broadcasts document
  updates to the whole world). Ownership hides things in the interface only. This is how GM journals and blind rolls
  already work, so the module accepts it: secrets never appear in a player window, but they are not hidden from a player
  who opens the browser console.
- `importFromJSON` works on world documents only, keeps the target's `_id`, `sort`, `ownership` and `folder`, and
  replaces everything else, including pages and flags. It also resets each page's ownership to the value in the JSON
  (verified in `client-document.mjs` and `world-collection.mjs`). Only `preUpdate` hooks are skipped; the normal update
  hooks still fire on every client (verified in `client-backend.mjs`).
- Modules can define JournalEntryPage sub-types through `documentTypes` in `module.json`. They are named
  `<moduleId>.<type>` at run time (verified).
- **Platform behaviour is accepted as it is (decided).** Where Foundry or pf2e behaves differently from what this
  document expects (how show-to-players brings a page forward in an open journal, what pf2e's metagame settings put on a
  result card, what a reroll keeps), the module follows the platform. No workaround is built and no task is planned to
  investigate or correct it.
- pf2e does not expose its level-based DC helper, so the DC table and adjustments live in this module's rules code,
  cited to GM Core.

## 4. Approaches considered

The deciding requirement is re-importing a design mid-run without losing progress. Because import replaces the whole
target journal, the import target cannot hold anything live.

1. **Design journal plus run journal (chosen).** A GM-only journal holds the design and is the import target. A second
   journal, one per run, holds the live state and the players' cards. Re-import touches only the first. Cost: two
   journals per infiltration, and a card is drawn from the design, not edited as a page.
2. **One journal, one page per card.** Each obstacle is a page shown directly to players. Closest to hand-made card
   journals, and a later editor would be "edit this page". Rejected: every re-import resets which cards are revealed,
   the run needs a second document anyway, and gates and triggers must point across pages.
3. **World settings** (what PF2e Subsystems does). Rejected: no `importFromJSON`, no compendiums, no ownership, and one
   setting is rewritten on every change.
4. **A module-defined actor with obstacle items.** Rejected: nothing confirms pf2e tolerates module-defined actor types,
   and nothing here needs it.
5. **A custom card window synced over sockets.** Rejected: a journal with revealed pages does this natively.

## 5. Architecture

Three layers:

- **Rules core** (`src/rules/`): plain TypeScript. Types for the design and the run log, the reducer that turns a
  design, a party and a log into the current state, condition and effect evaluation, the DC tables, the design checker,
  and (phase 2) the feasibility estimate. No Foundry imports. All Vitest tests live against this layer.
- **Foundry adapter** (`src/foundry/`): the three page sub-types and their data models, reading the party, appending log
  events, creating and revealing card pages, chat cards, the chat Apply button, settings, and the macro API.
- **Interface** (`src/ui/`): the GM view (an ApplicationV2 window), the card page sheet, and small dialogs.

### Documents

Three JournalEntryPage sub-types, declared in `module.json`:

| Sub-type | Lives in           | Seen by                | Holds                                  |
| -------- | ------------------ | ---------------------- | -------------------------------------- |
| `design` | the design journal | GM                     | the whole authored design, in `system` |
| `run`    | the run journal    | GM                     | the run's settings and its event log   |
| `card`   | the run journal    | players, once revealed | a pointer to one design element        |

- **Design journal:** created by the GM (or imported onto a stub). Default ownership none. It may hold ordinary text
  pages next to the design page (GM notes), and they survive in the JSON like any page.
- **Run journal:** created by "Start run" from a design and a start option. Entry default ownership is observer, the
  `run` page is none, and each `card` page is none until revealed. This is the same pattern as a hand-made card journal:
  the entry is visible, pages appear one at a time.
- The run refers to the design by the design journal's `_id` and finds the design page by type. It refers to design
  elements by the design's own string ids (section 6), never by page `_id`.
- If the module is disabled, its pages show as unavailable in Foundry and work again when it is re-enabled.

### State is a replayed log

The run stores an append-only log of events (a result, an AP change, a round end, an Edge Point grant, and so on). The
current state is never stored: it is computed by `reduce(design, party, log)` in the rules core.

- Undo marks an event as undone and replays the rest. Undoing any entry, not only the last, keeps derived facts
  consistent: IP caps, the band floor, first-time triggers, timers.
- Re-import replays the same log against the new design. An event that points at an id the design no longer has is kept,
  has no effect, and is listed as orphaned in the log. IP above a lowered requirement is clamped. Bands are re-evaluated
  from the same AP history.
- Sync needs no socket code. Appending an event is a document update, and every client re-renders from the update hook.
- Only GM users write. Players never update a document.

## 6. The design (authored data)

One `design` page per design journal. Every element has a stable string `id` chosen by the author (for example
`guard-post`), unique within the design. Text fields come in pairs where both audiences read them: `gmText` and
`playerText`.

**Top level**

- `schemaVersion`.
- `round`: a label for the fiction length ("10 minutes").
- `clock`: AP added by "End round" (default 1, the core rule, AoN 3066), with optional changes (`fromRound`, `amount`)
  and the option to turn it off.
- `startOptions`: each has a label, a starting AP (added to the visible pool), an optional minimum AP (a floor for
  effect-driven reductions, combined with the band floor), flags to set, and objectives to skip.
- `flags`: named GM toggles with a label and an initial value ("password learned", "the house was warned").
- `awareness`: see below.
- `objectives`, `obstacles`, `complications`, `opportunities`, `timers`, `edgeLibrary`, `preparation`.
- `howItWorks`: optional player text that replaces the built-in "How Infiltration Works" card.

**Shared pieces**

- **Scaled number:** `base`, plus `add` for each PC beyond `beyond` (for example 6, plus 1 per PC beyond 4).
- **Check option:** `id`; what is rolled (a skill, Perception, a save, a named Lore, a flat check, a pf2e action with a
  variant, or a Strike against an AC); a DC that is fixed or level-based from the party with a named adjustment; a
  player-facing `approach` line; a difficulty tag (`easier`, `harder`, `none`, or `auto`, which compares the DC to the
  party's level DC); `secret`; and three optional twists as data:
  - `onSuccess` effects (a loud option that adds AP on each success);
  - `dcOverrides`, a list of `when` condition and DC (a DC that drops after the first success);
  - `closedWhen`, a condition that removes the option.
- **Condition:** a small data language evaluated by the rules core: a flag's value, an obstacle overcome, an objective
  complete, a success recorded on an obstacle, a success recorded on a named option, total AP at least or below a
  number, a band or a threshold reached, a preparation activity succeeded, the round at least a number, the party's
  unspent Edge Points equal to a number, and `all`, `any`, `not`. A success on an obstacle is always known. A success on
  a named option is known only when the result named the option (section 8), so the design checker warns when a DC
  override or a closed option depends on one.
- **Effect:** AP change to the visible or hidden pool (a negative amount reduces and respects the floor), jump to the
  next band or to a named band, IP to an obstacle, grant an Edge Point (a library id or inline data), start a timer,
  trigger a complication, set a flag, and two reminder-only effects that are shown but never applied: a bonus or penalty
  note ("+1 circumstance to the next obstacle check") and an encounter note.
- **Results:** up to four degrees, each with `gmText`, optional `playerText`, and effects. A critical success with no
  result of its own uses the success result, and a critical failure the failure result (a rule of this module, not of
  the book); a success or a failure with none has none, and an empty result written for a critical degree makes it do
  nothing.

**Awareness**

- `bands`: an ordered list of named alert levels. Each has `id`, a name, `gmText`, a short in-fiction `playerText`, an
  optional `successText` (shown to the GM when the infiltration is completed while in this band), and one or more
  `thresholds`.
- A threshold has `id`, `from` (the AP where it starts), optional `gmText`, and optional `dcIncrease` (the total
  increase from this threshold on, not cumulative; when omitted it carries over from the previous threshold). A band
  starts at its first threshold, and the first band starts at 0.
- Bands are what players are told, what a jump aims at, and what the floor holds. Thresholds are where DC increases and
  first-time triggers sit. Example: a band "Uneasy" with thresholds at 6 and at 9 (+1 DC), then "Roused" at 12 and 15
  (+2 DC). A jump from 7 lands on 12, and at 10 a reduction can go down to 6. A band with one threshold is the simple
  case.
- `failAt`, with failure `gmText` and optional `playerText`. The design also has success `gmText` and `playerText`.
- `dcIncreaseAppliesTo`: obstacles only, or obstacles and complications.
- `floor`: none, or "never below the start of the highest band reached".
- `jump`: whether the jump button is offered, and the "one jump per encounter" rule.
- `reasons`: fixed one-click AP events, each a label and effects ("Fight", 2 AP). A reason can be marked as a fight,
  which opportunities can key on.

**Objectives**

- `id`, name, `gmText`, `playerText`, `hidden`, `order` (any or strict), and the obstacle ids. The name and `playerText`
  appear as a heading on the cards of its obstacles. While `hidden` is set that heading is left off and the GM view dims
  the objective. The GM can unhide it at any time.
- `completion`, one of:
  - `allObstacles`: every listed obstacle is overcome (the core rule, AoN 3061);
  - `ipTarget`: IP earned across its obstacles plus off-card progress reaches a scaled target, and every obstacle in
    `required` is overcome;
  - `pickN`: any N of its obstacles are overcome;
  - `eachPcAnyOne`: each PC has overcome any one of its individual obstacles.
- `autoComplete`: an optional condition that completes it outright (a band was reached).

**Obstacles**

- `id`, name, group or individual, IP needed, `gmText`, `playerText`, card art path, a size note, twists as rich text,
  and a payoff text shown to the GM on completion.
- `requirements`: text plus an optional condition. While the condition is false the obstacle is locked. `closedWhen`
  removes it. `autoComplete` overcomes it and applies listed effects (a prop that also jumps the band).
- 2 to 5 check options. Optional per-degree results that add effects on top of the core result (a critical failure that
  triggers a complication).

**Complications**

- `id`, name, card art, `gmText`, `playerText`, optional IP (it then behaves like an obstacle).
- `triggers`: any of threshold first reached, threshold reached every time, a critical failure on a named obstacle or
  option, a round number, or GM button only. `onlyIf` is an optional condition.
- `rollers`: one PC (others may Aid), every PC, or group-scored. Group scoring maps the count of successes to a degree
  with ordered rules (more than half, exactly half, fewer than half, none).
- Check options (none is allowed) and results. A complication with no check has one automatic result.
- `blocks`: which PCs are marked blocked until it is resolved.
- Bands and thresholds do not list complications. The GM view derives "first time: X" from the complications' triggers.

**Opportunities**

- Same shape as complications for options and results, with no IP.
- `availability`: once, repeatable, repeatable until it succeeds, or once per fight, plus an optional `onlyIf` condition
  and requirement text.

**Timers**

- `id`, name, length in rounds, `gmText`, optional `playerText`, and effects when it fires.
- Started by an effect, or by `startsWhen`: the first time a named threshold is reached.

**Patterns that need no extra schema**

- A gate with its own check (search for the hidden door, and a failure costs no AP) is an opportunity that is repeatable
  until it succeeds and whose success sets the flag the obstacle requires.
- A result that depends on a condition ("if the doors are barred, use the Failure result instead") stays GM text. The GM
  presses the other result button.
- A prop that finishes an obstacle outright and raises the alarm is the obstacle's `autoComplete` on a flag, with a jump
  effect that names the band.

**Edge Point library**

- `id`, name, `playerText`, `gmTruth`, kind (`good` or `poisoned`), poison type (`dud`, `cursed`, `leaky`), an optional
  restriction (text shown to players, plus optional target ids), and an optional hidden AP amount applied when gained or
  when spent.

**Preparation**

- Limits: activities per PC and per party, and an optional list of extra days, each with consequence text and effects.
- Activities: `id`, name, an optional compendium UUID for the rules text, traits (including `secret`), cost text,
  requirements (text plus an optional condition such as another activity having succeeded), check options, a maximum
  number of attempts, and four results. A result can carry `fakeAs`, the degree the players are shown instead.
- The module ships a starter design whose six activities point at the GM Core activities in the pf2e compendium (AoN
  3071). Their rules text is linked, not copied.

## 7. The run (live data)

The `run` page holds: `schemaVersion`, the design journal id, the party actor id, the "has acted" list for the current
round, and the log. The phase (`preparation`, `infiltration`, `ended`), the start option and the clock's paused state
are log events, so they can be undone like anything else.

- A run starts in the preparation phase when the design has preparation activities, otherwise in the infiltration phase.
- The start option is chosen when the infiltration phase begins, not when the run is created, because preparation can
  change it (a botched contact can warn the house). The "prep done" lock asks for it.
- An Edge Point grant stores the full Edge Point in the event, with the library id kept only for reference. A held Edge
  Point's own content is therefore a copy that a re-import never changes, and it stays held when its library entry or
  the grant effect that gave it is edited or removed. It is lost when a re-import makes the event that granted it no
  longer apply, or keeps its grant effect but stops it firing in that event; whatever that event acted on then waits
  again, so the GM gets it back by doing the thing again.

Each log event has an id, a timestamp, the user, the round it happened in, a type, a payload and an `undone` mark.
Types: start, result (target, option if known, PC if individual, degree, and whether it came from a button or a chat
message), manual adjustment (IP, visible AP, hidden AP, off-card progress, mark a PC done, mark an obstacle overcome,
mark an objective complete), end round, AP reason, band jump, flag change, Edge Point grant, spend and reveal,
complication triggered, dismissed and resolved, opportunity result, preparation result, timer start, and phase change.

## 8. Rules behaviour

All of this lives in the reducer and is covered by tests.

- **Core results** (AoN 3059): critical success 2 IP, success 1 IP, failure 1 AP, critical failure 2 AP. IP never
  exceeds what the obstacle needs. For an individual obstacle the result belongs to one PC, and a PC can overcome an
  individual obstacle once per objective (AoN 3062).
- **Off-card progress:** each objective has a counter the GM can change directly, for improvised checks. It counts
  toward an `ipTarget`. For `eachPcAnyOne` the GM can mark a PC done directly. The GM can also mark any obstacle
  overcome or any objective complete directly (the party got past it some other way).
- **AP pools:** visible and hidden. The total drives bands, DC increases, triggers and failure. Failed-check AP and the
  clock go to the visible pool. AP from preparation results goes to the hidden pool.
- **Bands and thresholds:** the current threshold is the last one whose `from` is at or below the total, and the current
  band is the band that holds it. The DC increase is the current threshold's value, added to obstacle checks, and to
  complication checks when the design says so. It applies to DCs and never to the Armor Class a Strike option is made
  against, which still follows its overrides.
- **What players see of AP:** there is one band, driven by the total, and player surfaces show that band's name and
  fiction text. Hidden AP can therefore move the band players see, without showing why. The optional AP number shows the
  visible pool only, so turning it on can let players infer hidden AP. It is off by default.
- **Floor:** when on, effect-driven reductions cannot take the total below the start of the highest band reached. The
  GM's manual minus buttons are never blocked.
- **Jump:** adds enough visible AP to reach the start of the next band. A jump effect that names a band raises the total
  to that band's start, and does nothing if the total is already there. With "one jump per encounter" on, a second jump
  before the next End round asks for confirmation instead of being refused.
- **Clock:** End round advances the round, clears "has acted", ticks timers, and adds the clock's AP unless paused.
- **Timers:** a timer with `startsWhen` starts by itself when its threshold is first reached, as part of the event that
  crossed it, and is undone with that event. Timers count down on End round. When one fires it appears under "Needs
  attention" with its effects ready to apply. Firing never applies effects without a GM click.
- **Triggers:** after every event the reducer checks complication triggers. A newly triggered complication is flagged
  for the GM. It is not shown to players until the GM chooses. First-time triggers fire once per run. A complication
  with no check applies its automatic result when the GM resolves the flag, not when it triggers.
- **Naming the option:** a result names its option when it comes from the chat Apply button, or when the GM clicks an
  option chip before the result button (an optional extra click). A plain result button records a result on the obstacle
  only.
- **Failure and completion:** reaching `failAt` shows the failure state and text. Completing every objective that was
  not skipped shows the success state, with the current band's `successText` when it has one. Neither locks the GM out.
- **Effects and automation:** when the module knows the context (a complication or opportunity result button, or a chat
  Apply that names the option), mechanical effects are applied in the same log entry. When it does not (an obstacle's
  quick buttons do not know which option was rolled), option-specific effects appear as one-click chips beside the
  obstacle. Reminder-only effects are always just shown.
- **Edge Points** (AoN 3070): an Edge Point turns a failed or critically failed obstacle or complication check into a
  success. Spending is manual first: Spend marks it used and posts a chat note, and the GM presses the result button.
  For a poisoned one the GM's card states what really happens (nothing, a critical failure, or hidden AP) and offers the
  matching button. A leaky Edge Point adds its hidden AP when gained or when spent, as authored. Reveal shows the truth
  to everyone or to the holder. A result that grants nothing creates nothing, and undoing a grant removes the Edge
  Point. Edge Points are a party pool. Each may have a holder, the PC who earned it: set automatically from a
  preparation result, optional everywhere else, and never required by quick create. Without a holder, reveal is to
  everyone. The GM can set or change the holder at any time, in one step, from the Edge Point's card in the GM view.
- **Party:** PCs are the character members of pf2e's active party. Party size and level feed scaled numbers and
  level-based DCs. With no active party the GM view shows a warning and individual tracking is unavailable.

## 9. Player cards

- A card is a `card` page in the run journal. It stores the kind and id of what it shows (an obstacle, a complication,
  an opportunity, an `eachPcAnyOne` objective, "Preparation", or "How Infiltration Works") and draws itself from the
  design and the current state.
- The Preparation card lists the activities that are not hidden: name, a link to the compendium entry, cost,
  requirements, and a Ways Through table with roll links. Secret activities roll as secret checks. It never shows
  results. Players learn a result from a chat card carrying the text for the degree they are shown (`fakeAs` when set)
  and from the Edge Point it grants, which looks normal.
- "Show to players" on any element creates its card page if needed, sets its ownership to observer (for everyone, or for
  chosen players), and calls Foundry's `Journal.show` so it comes to the front. "Hide" sets ownership back to none.
  Revealed cards stay in the journal's page list for players to flip between.
- Card layout, top to bottom: full-width art; an optional status strip; a size or progress line; the player description;
  a "Ways Through" table (difficulty tag, what is rolled, the approach line, a roll link); and a closing line inviting
  other ideas. DC numbers never appear. A completed card says so. Closed options are not listed.
- An `eachPcAnyOne` card lists every route, and each player sees whether their own character is done.
- The status strip shows the current band's name and `playerText` in place of the AP number, and the party's Edge Points
  by name and restriction. Poisoned ones look the same as good ones. Both parts can be turned off in settings. An active
  timer that has `playerText` shows there too, with its rounds left.
- The GM sees the same card plus a GM-only footer with the DCs.

**Roll links**

- Each row becomes a pf2e `@Check[...]` (or `[[/act ...]]` for an action with a variant) built at render time: the DC
  with the threshold's DC increase and overrides applied, `showDC:gm`, `traits:secret` when the option is secret, and a
  roll option of the form `pf2e-infiltrator:<run>:<element>:<option>`.
- Verified in source: with `showDC:gm` the DC label is removed for players, and the result message hides the DC unless
  the world's pf2e "show DCs" metagame setting is on. That setting is the GM's choice and the module leaves it alone.
- A row with no link: pf2e has no inline Strike against a fixed AC, and it cannot roll a Lore the character lacks. Those
  rows show the approach and "the GM resolves this roll", and the GM uses the result buttons.

## 10. GM view

One ApplicationV2 window per run, opened from a button on the run journal, a keybinding, or the API. Nothing that
changes a count is inside a collapsed panel.

- **Top strip:** the round with End round and pause; visible AP and hidden AP, each with minus and plus; the total; the
  current band and the DC increase in force; the jump button naming its target; a track of bands and thresholds from 0
  to the failure threshold; and the AP reason buttons.
- **Left column:** objectives in order with progress. Each obstacle has its state (locked and why, open, overcome,
  closed), IP with minus and plus, the four result buttons, a chip for each option that has a twist (click it before a
  result to name the option, or click its effect to apply just that), and a show-to-players control that also indicates
  what is currently shown. Individual obstacles have a row of PC chips: pick a PC, then a result. Finished PCs are
  marked, which is also how the GM sees who can use Smooth the Path (AoN 3068). Gate flags have a toggle in place. Each
  objective has its off-card progress counter. Opportunities sit below the objectives with their availability.
- **Right column:** "Needs attention" (triggered complications, fired timers, orphaned events after a re-import), active
  timers, Edge Points with their truth, a holder picker, and Spend and Reveal, the two always-visible buttons New Good
  EP and New Poisoned EP, the library to grant from, "has acted" toggles per PC, and the log with undo on every entry.
- **Quick create:** each button opens a tiny form with only the name focused, and Enter creates it. Optional fields:
  player text, restriction, poison type (cursed by default), hidden AP, holder, and "save to library", which adds it to
  the design page. A re-import replaces the design, so a saved entry lasts only if the author also adds it to the source
  file. The GM view says so when saving. Foundry's own Export Data on the design journal gets it back out.
- **Preparation tab:** activities with attempts used, a PC picker and four result buttons each, the limits, the
  extra-day consequences, and a "prep done" lock that moves the run to the infiltration phase.
- **Design check:** a panel listing the design checker's warnings (section 12).

## 11. Light automation and chat

- **Apply button:** when a chat message carries this module's roll option and pf2e has recorded an outcome
  (`flags.pf2e.context.outcome`, verified), the GM sees an Apply button on it naming the effect ("Success: +1 IP, Locked
  Door"). It appends the same event as the quick button and then shows as applied. Nothing is applied automatically.
- **Chat cards:** band changes (public, with the band's `playerText`), threshold crossings inside a band (GM only, since
  what players are told has not changed), a complication shown to players, Edge Point spends, round ends, a timer with
  `playerText` starting or firing, a preparation result (the text the players are shown), and failure or success (their
  `playerText`, when set) post a short public card, with GM-only details whispered to GMs. Chat cards can be turned off.
  Undo does not remove chat cards.

## 12. Import, format and checking

- **The file is a normal JournalEntry export:** one entry with a `design` page whose `system` is the design. It is
  imported with Foundry's own `importFromJSON` onto a stub or onto the existing design journal.
- The repository ships a JSON Schema for the design, a format document, and a small invented example design used by
  tests. Campaign designs are not committed here.
- Hard errors (wrong types, missing required fields) are caught by the data model when Foundry imports.
- **The design checker** is a pure function that returns warnings: thresholds not starting at 0 or out of order; a band
  with no threshold; a DC increase that drops at a later threshold; ids that point at nothing; duplicate ids; an
  `ipTarget` the smallest party cannot reach with the obstacles offered; an obstacle with fewer than 2 or more than 5
  options; a failure threshold at or below the last threshold. The API exposes it so an import workflow can read the
  warnings back.
- **PF2e Subsystems import (phase 2):** a pure converter from that module's export format to a design. Its events keep
  their ids as design ids. Live progress in the export is ignored.

## 13. Macro API

On `game.modules.get("pf2e-infiltrator").api`, GM only: open the GM view, start a run, end the round, add AP (pool,
amount, reason), jump band, apply a result, grant an Edge Point (library id or new), show a card (to all or to listed
users), undo, read the current state, and check a design.

## 14. Settings

World settings: the active run (what the API and keybinding target by default), status strip band line on or off, status
strip Edge Points on or off, show the visible AP number to players (off by default), and chat cards on or off.

## 15. Versioning

The design and the run each carry `schemaVersion`. Migrations run in the data models' migration step, so an old exported
design still imports. A change that older versions cannot read is a breaking change under the repository's commit rules.

## 16. Testing

- Vitest against the rules core, with no Foundry: degrees to IP and AP, IP caps, individual tracking, every completion
  type, scaled numbers, bands and DC increases, the floor, jumps, the clock and its overrides, timers, triggers (first
  time, every time, critical failure, round, `onlyIf`), group scoring, Edge Point grant, spend and reveal for each
  poison type, preparation results and limits, undo of any entry, replay against a changed design, the design checker,
  the converter, and migrations.
- Foundry-facing code is verified by running it in a throwaway world, as the repository's verification gate requires.

## 17. Phases

Each phase is several PRs, one concern each.

- **Phase 0, scaffold.** Project scaffold and CI, as the repository's instructions describe. No spike: the module's own
  Foundry-facing code is checked in a throwaway world as each PR is built, under the normal verification gate.
- **Phase 1, the acceptance test.** Rules core; documents and Start run; the GM view's run tab; player cards and roll
  links; Edge Points including quick create; complications, opportunities and timers; the preparation tab; chat cards
  and the Apply button; and the API calls the import workflow needs (check a design, start a run, grant an Edge Point,
  read the state). The last task converts the reference infiltration from its prose design into the JSON format, in the
  campaign's own workspace and not in this repository, imports it with Foundry's `importFromJSON`, and runs it end to
  end in a throwaway or duplicated world. That design exists today as prose only.
- **Phase 2.** The feasibility panel (checks, rounds and expected AP for the party size, using the planning arithmetic
  in the skill's `dc-guide.md`, labelled as an estimate), the PF2e Subsystems converter, and the rest of the API.
- **Phase 3.** The in-Foundry editor: an edit mode covering every design field, with the design checker live.

## 18. Left to the builder

- File layout inside each layer, class names, and template structure.
- Exact field names and the TypeScript and data model definitions, as long as they carry what section 6 lists.
- How the log is stored for efficient updates (an id-keyed object is suggested).
- Visual styling within Foundry's own theme variables.
- The wording of user-facing strings.

## 19. The editor (phase 3)

Added when phases 1 and 2 were built, so it is written against the code that exists. Section 17 asks for "an edit mode
covering every design field, with the design checker live".

**Where it lives.** The editor is the edit mode of the `design` page's own sheet. Foundry already gives every journal
page a view mode and an edit mode and a control to switch between them, so the module adds no second window and no
separate "editor" concept. A GM who can edit the design journal can edit the design. Players never can.

**What it writes.** The design page's `system`, and nothing else. There is no draft copy: each committed field change is
one document update, so every open GM view replays the run against the new design at once, exactly as it does after a
re-import. An edit is refused, with the reason shown at the field, when the result would not parse. Section 10's warning
about "save to library" applies to every edit: a re-import replaces the design, so changes last only if they are also
made in the source file, and the editor says so once, at the top. Foundry's own Export Data gets the edited design back
out.

**One schema source still holds.** The form is not written field by field. It is generated from the same schema that
gives the types, the validation and the JSON Schema: a pure description of the design's fields (kind of control, whether
it is optional, its choices, what kind of element an id field points at) that the interface renders. A new design field
therefore appears in the editor without interface work, and a test fails when a field has no label in the language file.

**Layout.** A navigation column lists the design's parts (overview and clock, awareness, flags, start options,
objectives with their obstacles, complications, opportunities, timers, the Edge Point library, preparation) and the
elements in each, with add, duplicate, delete and reorder. The main column edits the selected part or element:

- text, numbers, toggles and choices as ordinary inputs; GM and player text side by side; rich text where the card shows
  rich text; an image picker for card art;
- lists (check options, thresholds, effects, results by degree) with add, remove and reorder;
- a pointer to another element (an obstacle in an objective, a threshold in a trigger, a library entry in a grant) as a
  choice of the elements that exist, never a typed id;
- a condition as a small builder: pick a kind, fill its fields, and nest `all`, `any` and `not`;
- an effect as a kind plus its fields, in the same way;
- a DC as fixed or level-based with its adjustment, showing the number it resolves to for the current party.

**Ids.** A new element gets an id derived from its name, made unique. Renaming an id is one action that also updates
every reference to it, so a rename can never orphan a pointer. Deleting an element that others point at is allowed and
the checker then says what points at nothing. A running run refers to elements by id, so the editor warns before a
rename or a delete when a run of this design exists.

**The checker is live.** Its warnings are listed in a panel that is always visible in edit mode, each one a link to the
element it is about, and marked at that element. The feasibility estimate from phase 2 sits beside it and is recomputed
on every change, so an author sees where the thresholds fall as they move them.

**Rules and interface split.** Everything that changes a design is a pure function in the rules core (set a field, add,
duplicate, delete and reorder an element, rename an id with its references, the field description itself), with tests.
The interface only renders the description and calls those functions.

**Not in the editor.** Authoring a run's live state (that is the GM view), editing more than one design at a time, and
undo beyond what the fields themselves give. A blank design is created with a "New design" action next to the starter
design.
