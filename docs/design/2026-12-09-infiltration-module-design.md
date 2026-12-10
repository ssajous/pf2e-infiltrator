# pf2e-infiltrator: module design

Status: implemented (phases 0 to 3); this document describes the module as built. Date: 2026-12-09.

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
- Author designs as JSON generated outside Foundry and imported with Foundry's own `importFromJSON`, or in the design
  editor inside Foundry (section 19).
- Let the GM improvise at the table: on-the-fly Edge Points and off-card point changes, without authoring anything.
- Acceptance: a reference infiltration (a private campaign design, kept outside this repository) runs end to end. It
  exercises a pick-one individual objective, a pooled objective with gated obstacles and a loud option, an obstacle that
  a prop auto-completes with a band jump, AP bands split into thresholds with first-time complications, +1 and +2 DC
  increases, the band floor, two band-started timers, a 10 minute round clock, a group-scored complication, a
  complication with no check, opportunities that reduce AP, secret and fake and cursed Edge Points from preparation,
  earlier-scene Edge Point grants, on-the-fly Edge Points, and a starting AP chosen from start options.

**Non-goals (for now)**

- Chases, research and influence. Starfinder. Languages other than English.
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
  replaces everything else, including pages and flags. Each page keeps only the default level of its ownership in the
  JSON; per-user levels are dropped (verified in `client-document.mjs` and `world-collection.mjs`). The import skips
  `preUpdateJournalEntry` and fires no page hooks; `updateJournalEntry` still fires on every client, with `pages` in the
  change (verified in `client-backend.mjs`), and that is the hook the module reacts to.
- `importFromJSON` does not refuse a page that breaks the module's schema. The design page's data model therefore stores
  and loads any design, and the design sheet lists each schema error with its path (section 12). Foundry drops a
  top-level key of `system` that the data model does not list before the module reads it, so a misspelt top-level design
  key is lost without an error; an unknown key anywhere deeper is a schema error.
- Modules can define JournalEntryPage sub-types through `documentTypes` in `module.json`. They are named
  `<moduleId>.<type>` at run time (verified).
- **Platform behaviour is accepted as it is (decided).** Where Foundry or pf2e behaves differently from what this
  document expects (how show-to-players brings a page forward in an open journal, what pf2e's metagame settings put on a
  result card, what a reroll keeps), the module follows the platform. No workaround is built.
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
  the player projections (what a card or the status strip may show), the feasibility estimate, the PF2e Subsystems
  converter, and the editing rules behind the editor. No Foundry imports. Most Vitest tests live against this layer.
- **Foundry adapter** (`src/foundry/`): the three page sub-types and their data models, reading the party, appending log
  events, creating, revealing and naming card pages, chat cards, settings, and the commands the GM view and the API
  share. The macro API sits on top, in `src/api/`.
- **Interface** (`src/ui/`): the GM view (an ApplicationV2 window), the card page sheet, the design page sheet with its
  editor, the feasibility panel, the chat Apply button, the PF2e Subsystems import dialog, and small dialogs.

### Documents

Three JournalEntryPage sub-types, declared in `module.json`:

| Sub-type | Lives in           | Seen by                | Holds                                  |
| -------- | ------------------ | ---------------------- | -------------------------------------- |
| `design` | the design journal | GM                     | the whole authored design, in `system` |
| `run`    | the run journal    | GM                     | the run's settings and its event log   |
| `card`   | the run journal    | players, once revealed | what one card shows (section 9)        |

- **Design journal:** imported onto a stub, made from the starter design, made blank with "New design" (section 19), or
  made by the PF2e Subsystems import. Default ownership none. It may hold ordinary text pages next to the design page
  (GM notes, or the import's "Import notes" page), and they survive in the JSON like any page.
- **Run journal:** created by "Start run" on a design journal, named after the design ("(run)", then "(run 2)" and so
  on), and made the active run. Entry default ownership is observer, the `run` page is none, and each `card` page is
  none until revealed. This is the same pattern as a hand-made card journal: the entry is visible, pages appear one at a
  time.
- A card page is named for players by what it shows: the element's current name, or the kind of card ("Objective",
  "Preparation") for a hidden objective and for the run's own cards. The active GM's client renames card pages after any
  change to the run or its design (an append, an undo, a re-import), so a page name never keeps a name players should no
  longer see.
- The run refers to the design by the design journal's `_id` and finds the design page by type. It refers to design
  elements by the design's own string ids (section 6), never by page `_id`.
- The run records pf2e's active party when it starts and plays with that party while the party actor exists, falling
  back to the active party when it does not (section 8).
- If the module is disabled, Foundry cannot load its page sub-types: its pages are missing from their journals, with
  errors in the console, and their data stays stored until the module is enabled again.

### State is a replayed log

The run stores an append-only log of events (a result, an AP change, a round end, an Edge Point grant, and so on). The
current state is never stored: it is computed by `reduce(design, party, log)` in the rules core.

- Undo marks an event as undone and replays the rest; Redo takes the mark away. Undoing any entry, not only the last,
  keeps derived facts consistent: IP caps, the band floor, first-time triggers, timers.
- Re-import, or an edit in the editor, replays the same log against the new design. An event that points at an id the
  design no longer has is kept, has no effect, and is listed as orphaned in the log and under "Needs attention". IP
  above a lowered requirement is clamped. Bands are re-evaluated from the same AP history.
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

- **Scaled number:** a plain number, or `base` plus `add` for each PC beyond `beyond` (for example 6, plus 1 per PC
  beyond 4).
- **Check option:** `id`; what is rolled (a skill, Perception, a save, a named Lore, a flat check, a pf2e action with an
  optional variant, or a Strike against an AC); a DC that is fixed or level-based from the party with a named
  adjustment; a player-facing `approach` line; a difficulty tag (`easier`, `harder`, `none`, or `auto`, which compares
  the DC to the party's level DC); `secret` (an option of a preparation activity with the `secret` trait also rolls in
  secret); and three optional twists as data:
  - `onSuccess` effects (a loud option that adds AP on each success);
  - `dcOverrides`, a list of `when` condition and DC (a DC that drops after the first success);
  - `closedWhen`, a condition that removes the option.
- **Condition:** a small data language evaluated by the rules core: a flag's value, an obstacle overcome, an objective
  complete, a success recorded on an obstacle, a success recorded on a named option, total AP at least or below a
  number, a band or a threshold reached (section 8), a preparation activity succeeded, the round at least a number, the
  party's unspent Edge Points equal to a number, and `all`, `any`, `not`. A success on an obstacle is always known. A
  success on a named option is known only when the result named the option (section 8), so the design checker warns
  wherever a condition depends on one, and where a trigger waits for a critical failure on a named option.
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
  the objective. The GM can hide or show the heading at any time, as a log event.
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
- 2 to 5 check options (the checker warns otherwise). Optional per-degree results that add effects on top of the core
  result (a critical failure that triggers a complication).

**Complications**

- `id`, name, card art, `gmText`, `playerText`, optional IP (it then behaves like an obstacle).
- `triggers`: any of threshold first reached, threshold reached every time, a critical failure on a named obstacle or
  option, a round number, or GM button only. `onlyIf` is an optional condition.
- `rollers`: one PC (others may Aid), every PC, or group-scored. Group scoring maps the share of PCs who succeeded to a
  degree, with one rule for each share it covers: more than half, exactly half, fewer than half (at least one), or none.
  The shares do not overlap, so the order of the rules does not matter.
- Check options (none is allowed) and results. A complication with no check has one automatic result.
- `blocks`: which PCs are marked blocked until it is resolved: nobody, the PCs who roll on it (the default, AoN 3067),
  or every PC.
- Bands and thresholds do not list complications. The GM view derives "first time: X" from the complications' triggers.

**Opportunities**

- Same shape as complications for options and results, with no IP.
- `availability`: once, repeatable, repeatable until it succeeds, or once per fight (it comes back after each AP reason
  marked as a fight), plus `requirements` (text and an optional condition) as obstacles have.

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

- `id`, name, `playerText`, `gmTruth`, one kind (`good`, or one of the poisoned kinds `dud`, `cursed` and `leaky`), and
  an optional restriction (text shown to players, plus the obstacles or complications it is meant for). Only a `leaky`
  one has hidden AP: an amount, and whether it is paid when the Edge Point is gained or when it is spent.

**Preparation**

- Limits: activities per PC and per party for each day of preparation, and an optional list of extra days, each with
  consequence text and effects.
- Activities: `id`, name, an optional compendium UUID for the rules text, traits (the `secret` trait makes every option
  roll in secret), `hidden` (left off the players' Preparation card), cost text, requirements (text plus an optional
  condition such as another activity having succeeded), check options, a maximum number of attempts for the whole party,
  and four results. A result can carry `fakeAs`, the degree the players are shown instead.
- The module ships a starter design whose six activities point at the GM Core activities in the pf2e compendium (AoN
  3071), with one placeholder objective. Their rules text is linked, not copied.

## 7. The run (live data)

The `run` page holds: `schemaVersion`, the design journal id, the party actor id recorded at start, the "has acted" list
for the current round, and the log. "Has acted" is a stored field, not a log event: the GM toggles it, End round clears
it in the same update, and undo does not touch it. The phase (`preparation`, `infiltration`), the start option and the
clock's paused state come from log events, so they can be undone like anything else.

- A run starts in the preparation phase when the design has preparation activities, otherwise in the infiltration phase.
- The start option is chosen when the infiltration phase begins, not when the run is created, because preparation can
  change it (a botched contact can warn the house). "Start run" asks for it on a design without preparation, and the
  "prep done" lock asks for it otherwise. The start event begins the infiltration phase.
- Every event that grants an Edge Point stores the whole Edge Point: a grant event holds it, and an event whose effects
  grant one records what they granted. The library id is kept only for reference. A held Edge Point's own content is
  therefore a copy that a re-import never changes, and it stays held when its library entry or the grant effect that
  gave it is edited or removed. It is lost when a re-import makes the event that granted it no longer apply, or keeps
  its grant effect but stops it firing in that event; whatever that event acted on then waits again, so the GM gets it
  back by doing the thing again. An Edge Point granted as the run opens belongs to no event and follows the design; the
  checker warns about such a grant.

The log is an object keyed by event id, so appending or undoing one event is a one-key update. Each event has an id, a
sequence number that sets the replay order, a timestamp, the user, a kind with that kind's own fields, and an `undone`
mark. The round an event happened in is derived on replay, not stored. Kinds: start (with the start option), phase
change, result (target, degree, option if known, PC, and whether it came from a button or a chat message, naming the
message), the GM's manual changes (IP, visible AP, hidden AP, off-card progress, and marking a PC done, an obstacle
overcome or an objective complete, or clearing the mark), end round, clock pause, AP reason, band jump (naming its
band), flag change, an objective's heading hidden or shown, an option's effects applied on their own, Edge Point grant,
holder change, spend and reveal, complication triggered by hand, a complication's PC named, complication dismissed,
resolved, and resolved for the whole party (successes out of rollers), opportunity result, preparation result, extra day
of preparation, timer start, and a timer's effects applied or the timer dismissed. A timer's Apply or dismissal, and a
complication's dismissal, name the state the GM saw (section 8).

Three more kinds keep the improvised checks the GM makes up at the table: `improvisedCheck` (the check's id, name,
optional objective and what each degree does; the same id again replaces the definition), `improvisedResult` (the id,
the degree and an optional PC) and `improvisedCheckRemoved`. They are described in
`docs/design/2026-12-10-gm-view-focus-mode-design.md`, section 5.8.

## 8. Rules behaviour

The rules here live in the reducer and are covered by tests; a few notes say how the GM view presents them.

- **Core results** (AoN 3059): critical success 2 IP, success 1 IP, failure 1 AP, critical failure 2 AP. IP never
  exceeds what the obstacle needs. For an individual obstacle the result belongs to one PC, and a PC can overcome an
  individual obstacle once per objective (AoN 3062).
- **Off-card progress:** each objective has a counter the GM can change directly, for improvised checks. It counts
  toward an `ipTarget`. For `eachPcAnyOne` the GM can mark a PC done directly. The GM can also mark any obstacle
  overcome or any objective complete directly (the party got past it some other way).
- **Improvised checks:** a result applies the definition in force at that point in the log, so a later edit never
  rewrites earlier results. Its IP goes to the named objective's off-card progress, the ledger above, and its AP is
  gained as an obstacle result's AP is, so thresholds, bands and first-time complications follow as for any failure.
  With no objective the check only keeps a tally. Removing a check leaves its logged results as they were. Details in
  `docs/design/2026-12-10-gm-view-focus-mode-design.md`, section 5.8.
- **A result marks the PC:** during the infiltration, a result that names a PC (a GM view button in either layout, a
  chat Apply, or an improvised result) also marks that PC as having acted, since attempting a check takes the PC's turn
  (AoN 3059). It does not mark anyone in preparation, which has no rounds, and undoing the result leaves the mark, as
  with every change to "has acted" (section 7). Details in `docs/design/2026-12-10-gm-view-focus-mode-design.md`,
  section 5.9.
- **Locks never block the GM** (section 2). A locked or closed obstacle, an unavailable opportunity, an activity whose
  requirements are unmet or whose limit is used up, and a complication that is not waiting all still take results, in
  any phase and after failure or success. Their controls look subdued but stay enabled, the result applies, and its log
  entry is tagged with what stood against it ("Recorded while locked").
- **Overcome and closed:** an obstacle overcome outright, by the GM's mark or by its own `autoComplete`, counts as
  overcome everywhere: toward an `ipTarget` with all the IP it needs, and as done for every PC. An `autoComplete` is
  sticky: once its condition has held, the obstacle or objective stays complete. An obstacle whose `closedWhen` holds
  and that is not overcome is closed: strict order steps over it, and an `allObstacles` objective no longer needs it.
- **AP pools:** visible and hidden. The total drives bands, DC increases, triggers and failure. Failed-check AP and the
  clock go to the visible pool. Every AP change a preparation result makes, its jumps included, goes to the hidden pool
  whatever pool the effect names; an extra day's effects use the pools they name.
- **Bands and thresholds:** the current threshold is the last one whose `from` is at or below the total, and the current
  band is the band that holds it. The DC increase is the current threshold's value, added to obstacle checks, and to
  complication checks when the design says so. It applies to DCs and never to the Armor Class a Strike option is made
  against, which still follows its overrides.
- **Reached:** a threshold or a band is reached once the highest total the run has had is at or above its start, and it
  stays reached when the total drops. The floor, first-time triggers, the `bandReached` and `thresholdReached`
  conditions, and failure all read it, so a re-import with moved thresholds re-evaluates them from the same history.
- **What players see of AP:** there is one band, driven by the total, and player surfaces show that band's name and
  fiction text. Hidden AP can therefore move the band players see, without showing why. The optional AP number shows the
  visible pool only, so turning it on can let players infer hidden AP. It is off by default. While the run prepares,
  players see no band: the infiltration has not begun, and hidden AP from a secret result must not show how it went.
  When the infiltration begins, their surfaces show the band in force.
- **Floor:** when on, effect-driven reductions cannot take the total below the start of the highest band reached. A
  start option's minimum AP is a floor of the same kind. The GM's manual minus buttons are never blocked.
- **Jump:** the jump button names the next band and adds enough visible AP to reach its start. The event names that
  band, so the jump lands where the button said whatever is undone before it. A jump effect goes to the next band or to
  a named band, raises the total to that band's start, and does nothing if the total is already there. Any jump that
  moves the total counts toward "one jump per encounter", whether the GM or an effect made it, except a jump during
  preparation, which is no encounter. With the rule on, a second jump before the next End round asks for confirmation
  instead of being refused.
- **Clock:** End round advances the round, clears "has acted", ticks timers, and adds the clock's AP unless paused.
- **Timers:** a timer starts from an effect, or by itself through `startsWhen` the first time its threshold is reached,
  as part of the event that crossed it, and is undone with that event. Starting a timer that is running or has fired
  leaves it as it is. Timers count down on End round. When one fires it appears under "Needs attention" with its effects
  ready to apply. Firing never applies effects without a GM click. Apply and Dismiss act only on the firing the GM saw,
  named by the event that started the timer, so an undo before them never makes them act on a later start. The GM can
  also cancel a running timer.
- **Triggers:** after every event the reducer checks complication triggers. A newly triggered complication is flagged
  for the GM. It is not shown to players until the GM chooses. First-time triggers fire once per run, and one whose
  `onlyIf` does not hold when it fires is spent all the same. A start option's AP or a jump that passes several
  thresholds fires the first-time triggers of each, and the GM dismisses those that do not fit. A complication with no
  check applies its automatic result when the GM resolves the flag, not when it triggers.
- **Complications:** a complication triggered by a critical failure falls on the PC of that result, and one the GM
  triggers by hand on the PC the GM names. Otherwise the GM names the PC of a one-PC complication with a separate event,
  which does nothing to a complication that is not waiting. Until then, a one-PC complication that blocks its rollers
  blocks nobody. An every-PC complication waits until each party member has a result; a group-scored one resolves once,
  from how many of the PCs who rolled succeeded. A dismissal names the trigger the GM saw it waiting on and clears only
  that one, never a trigger an undo has put in its place.
- **Naming the option:** a result names its option when it comes from the chat Apply button, or when the GM clicks an
  option chip before the result button (an optional extra click). A plain result button records a result on the obstacle
  only.
- **Failure and completion:** failure is reaching `failAt`, and once reached it stays, even if AP later drops.
  Completing every objective that was not skipped shows the success state, with the current band's `successText` when it
  has one; success follows the objectives as they stand. The two are independent, so a run can show both. Neither locks
  the GM out.
- **Effects and automation:** when the module knows the context (a complication or opportunity result button, or a chat
  Apply that names the option), mechanical effects are applied in the same log entry. When it does not (an obstacle's
  quick buttons do not know which option was rolled), option-specific effects appear as one-click chips beside the
  obstacle. Reminder-only effects are always just shown.
- **Edge Points** (AoN 3070): an Edge Point turns a failed or critically failed obstacle or complication check into a
  success. Spending is manual first: Spend marks it used and posts a chat note, and the GM presses the result it
  suggests: a success for a good or a leaky one, a critical failure for a cursed one, and nothing for a dud. The GM view
  offers that result as a follow-up with a choice of where it goes (waiting complications, then open obstacles), picked
  by itself only when there is exactly one. Whether the follow-up was applied is kept by the GM view window, not the
  run, so a reload or a second GM's window offers it again. A leaky Edge Point adds its hidden AP when gained or when
  spent, as authored. Reveal shows the truth to everyone or to the holder. A reveal is settled when it is made: a reveal
  to the holder goes to the PC who holds it then, and a later change of holder neither widens it nor moves it. A result
  that grants nothing creates nothing, and undoing a grant removes the Edge Point. Edge Points are a party pool. Each
  may have a holder, the PC who earned it: set automatically from a preparation result, optional everywhere else, and
  never required by quick create. Without a holder, reveal is to everyone. The GM can set or change the holder at any
  time, in one step, from the Edge Point's card in the GM view. A restriction that names obstacles or complications
  marks the Edge Point as usable there in the GM view; it is a hint and never stops a spend.
- **Preparation limits** count per day: each extra day the party takes allows as many attempts again. An activity's
  maximum attempts is for the whole party, whatever the days.
- **Declined events:** an event the run gives nothing to do stays in the log, changes nothing, posts no chat card, and
  is tagged "Changed nothing": a second start, an extra day taken twice, a second result from a PC who has already faced
  an every-PC complication, a second event from one chat message, or an Apply or a dismissal whose ground an undo took
  away.
- **Party:** PCs are the character members of the party the run recorded when it started (pf2e's active party then), or
  of pf2e's active party once that actor is gone. Party size and level feed scaled numbers and level-based DCs; the
  level is pf2e's own party level, the rounded mean of the characters' levels. With no party the GM view shows a
  warning, individual tracking is unavailable, and level-based DCs are for level 1.

## 9. Player cards

- A card is a `card` page in the run journal. It stores the kind and id of what it shows (an obstacle, a complication,
  an opportunity, or an objective) or one of the run's own cards ("Preparation" and "How Infiltration Works"), and draws
  itself from the design and the current state. Only an `eachPcAnyOne` objective has a card of its own; other objectives
  appear as the heading on their obstacles' cards. A card's page is named as section 5 says, so its title never names a
  hidden objective.
- The Preparation card lists the activities that are not hidden: name, traits, a link to the compendium entry, cost,
  requirements, and a Ways Through table with roll links. Secret activities roll as secret checks. What it shows is
  drawn from the design and the party, never the run (only the DCs inside its roll links follow the run), so it never
  shows results, attempts or availability, which could give a faked result away. Players learn a result from a chat card
  carrying the text for the degree they are shown (`fakeAs` when set) and from the Edge Point it grants, which looks
  normal.
- The "How Infiltration Works" card shows the design's `howItWorks` text, or the module's own short text: what a card
  is, how to roll from it, what the band line means, what an Edge Point does, and links to Aid and Follow the Expert in
  the pf2e compendium.
- "Show to players" on an element creates its card page if needed, sets its ownership to observer for everyone, or for
  chosen players with the page's default left at none so it never inherits the run journal's default, and calls
  Foundry's `Journal.show` so it comes to the front for them. Showing again to more players adds them. "Hide" sets
  ownership back to none. Revealed cards stay in the journal's page list for players to flip between. A complication can
  be shown while it waits; showing it also posts its name and player text in chat to the players it newly reached.
- Card layout, top to bottom: full-width art; an optional status strip; a size or progress line; the player description;
  a "Ways Through" table (difficulty tag, what is rolled, the approach line, a roll link); and a closing line inviting
  other ideas. DC numbers never appear. A completed card says so. Closed options are not listed.
- An `eachPcAnyOne` card lists every route, and each player sees whether their own character is done. Only characters in
  the run's party count: a player whose characters are all outside the party is told nothing about being done.
- The status strip shows the current band's name and `playerText` in place of the AP number, and the party's unspent
  Edge Points by name, player text, holder and restriction. Poisoned ones look the same as good ones until one is
  revealed to that player. An active timer that has `playerText` shows there too, by that text and never by its name,
  with its rounds left. Three world settings choose what the strip shows (section 14): the band, the Edge Points, and
  the visible AP number.
- The GM sees the same card plus a GM-only footer with the DCs, each line naming its element (an Armor Class for a
  Strike).

**Roll links**

- Each row becomes a pf2e `@Check[...]` (or `[[/act ...]]` for an action, with its variant when it has one) built at
  render time: the DC with the threshold's DC increase and overrides applied, `showDC:gm`, `traits:secret` when the
  option rolls in secret, and a roll option of the form `pf2e-infiltrator:<run>:<element>:<option>`.
- Verified in source: with `showDC:gm` the DC label is removed for players, and the result message hides the DC unless
  the world's pf2e "show DCs" metagame setting is on. That setting is the GM's choice and the module leaves it alone.
  The DC is still in the link's markup on the player's client, as pf2e builds inline checks: screen-level secrecy, as
  section 3 accepts.
- A row with no link: pf2e has no inline Strike against a fixed AC, and it cannot roll a Lore the character lacks. An
  action or Lore whose slug pf2e's enricher would not read safely gets no link either. Those rows show the approach and
  "the GM resolves this roll", and the GM uses the result buttons.

## 10. GM view

One ApplicationV2 window per run, opened by "Start run", from a control on the run journal, a keybinding (Alt+I by
default, for the active run), or the API. It has three tabs: Run, Preparation and Estimate. A new window opens on
Preparation while the run prepares and on Run otherwise. The AP pools, the round and its controls, and the party's
has-acted state are always visible in both layouts; in focus mode every other count-changing control is in the focused
item's pane, one click from the list.

The Run tab has two layouts, chosen per user with a toggle in the title row (focus by default, remembered per user).
**Focus** is described in `docs/design/2026-12-10-gm-view-focus-mode-design.md`: a command bar and party bar that never
scroll, a list of everything in the run with "Needs you" first, and one focused item with its controls. **Full view** is
the layout described below, plus an Improvised section in the right column and a New improvised check button beside the
Edge Point ones, so nothing is focus-only. Everything below describes Full view; the focus design says where each
control goes in focus mode.

- **Top strip:** the failure and success banners with their GM texts (collapsible, and never disabling anything); the
  round with End round, pause, and what the next End round adds; visible AP and hidden AP, each with minus and plus; the
  total against the failure point; the current band and the DC increase in force; the jump button naming its band and
  the AP it adds; a track of bands and thresholds from 0 to the failure point, each threshold with its DC increase, a
  mark when reached, and its first-time complications by name; and the AP reason buttons. "Players see:" lists every
  card shown and to whom, each with Hide; it heads the Preparation tab too.
- **Left column:** objectives in order with progress, a hidden objective's heading dimmed with a control to show or hide
  it, and Mark complete. Each obstacle has its state (locked and why, open, overcome, closed), IP with minus and plus,
  Mark overcome, the four result buttons, a chip for every option (click it before a result to name the option; an
  option with a twist is marked), one-click chips for option effects owed by a result that named no option, and a
  show-to-players control that also says whom it is shown to. Individual obstacles have a row of PC chips: pick a PC,
  then a result. Finished PCs are marked, which is also how the GM sees who can use Smooth the Path (AoN 3068), and PCs
  held up by a waiting complication carry a mark too. Gate flags have a toggle in place, and every flag has one below.
  Each objective has its off-card progress counter. Opportunities sit below the objectives with their availability. The
  result controls of something locked, closed or unavailable look subdued but stay enabled (section 8).
- **Right column:** a bar of links to its sections, which stays in view while the column scrolls. "Needs attention"
  (triggered complications with their PC picker, options, result buttons or successes picker, and Dismiss; fired timers
  with Apply and Dismiss; orphaned events after a re-import, with Undo); a picker to trigger a complication by hand;
  active timers with their rounds left and Cancel; Edge Points with their truth, a holder picker, Spend, Reveal to
  everyone and Reveal to holder, the follow-up result once spent, and where each is meant to be used; the two
  always-visible buttons New Good EP and New Poisoned EP; the library to grant from; "has acted" toggles per PC; the
  latest reminder notes; the design check; and the log, newest first, with Undo or Redo on every entry and tags for
  undone, orphaned, declined ("Changed nothing") and "recorded while" entries.
- **Quick create:** each button opens a tiny form with only the name focused, and Enter creates it. Optional fields:
  player text, the truth, restriction, poison type (cursed by default), hidden AP and when it is paid (required for a
  leaky one only), holder, and "save to library", which adds it to the design page. A re-import replaces the design, so
  a saved entry lasts only if the author also adds it to the source file. The GM view says so when saving. Foundry's own
  Export Data on the design journal gets it back out.
- **Preparation tab:** activities with their compendium link, availability, attempts used, options with DCs, a PC picker
  and four result buttons each, and their results (the true degree, and the degree shown when faked); the days taken,
  the limits and what each PC has left; the extra days, each with its consequences and a button to take it; Show for the
  Preparation and How Infiltration Works cards; and a "prep done" lock that asks for the start option and begins the
  infiltration. Its controls stay live after the lock, which the tab shows.
- **Estimate tab:** the feasibility panel (section 17) for the run's design and party.
- **Design check:** a panel listing the design checker's warnings (section 12), and the warning when there is no party.
- Apply, Dismiss and Cancel on a timer or a complication carry the state the control was drawn with, so the event acts
  only on that state. If the run has moved on since, the event is declined (section 8).

## 11. Light automation and chat

- **Apply button:** when a chat message carries this module's roll option and pf2e has recorded an outcome
  (`flags.pf2e.context.outcome`, verified), the GM sees an Apply button on it naming the effect ("Success: +1 IP, Locked
  Door", with the option's own effects). It appends the same event as the GM view's button, with the option, the PC when
  the roller is a party member, and the message. Nothing is applied automatically.
  - Applied is read from the log, not stored on the message: the first live event that carries a message claims it, a
    later one is declined, and undoing the first makes the message appliable again. The button then says whether the
    result took effect, changed nothing, or names something the design no longer has. A reroll is a new message, so it
    offers Apply again.
  - Apply follows who rolls. A result that must be one PC's (an individual obstacle, a preparation activity, most
    complications) needs a roller from the party; a group-scored complication, or an every-PC complication the roller
    has already faced, is resolved from the GM view instead, and the message says so.
  - It works for obstacles, complications, opportunities and preparation activities. A secret check reaches only the GM,
    whose copy carries the roll option, so Apply works there too.
- **Chat cards:** an event posts short cards, public ones to everyone and GM details whispered to the GMs:
  - a band change: public with the band's name and `playerText`, except a band lowered by the GM's manual AP change, and
    any band change while the run prepares, which go to the GMs only; when the infiltration begins, one public card
    tells the band in force unless it is the first;
  - a threshold reached inside a band: GM only, since what players are told has not changed (a band's first threshold is
    told with the band);
  - a round end: public with the new round's number and the design's length of a round;
  - an Edge Point spent: public by name and player text, the kind and truth to the GMs;
  - an Edge Point revealed: public for a reveal to everyone, whispered to the holder's players for a reveal to the
    holder;
  - a timer starting or firing: public only when it has `playerText`, under a fixed heading and never by its name;
  - a preparation result: public with the activity's name, the degree shown and its text (none for a hidden activity),
    the true degree to the GMs;
  - failure or success: public only with the design's `playerText` for it.

  A complication shown to players also posts its name and player text to the players it newly reached. Chat cards can be
  turned off (section 14). Undone, orphaned and declined events post none, and undo does not remove a card.

## 12. Import, format and checking

- **The file is a normal JournalEntry export:** one entry with a `design` page whose `system` is the design. It is
  imported with Foundry's own `importFromJSON` onto a stub or onto the existing design journal. The API's
  `createDesignJournal` does the same onto a new entry, after checking the design against the schema.
- The repository ships a JSON Schema for the design (`schemas/design.schema.json`, written from the design schema by
  `npm run schema`; a test fails while it is out of date), a format document (`docs/format.md`), the starter design
  (`designs/starter-design.json`, behind the Journal sidebar's Starter Design button), and a small invented example
  design used by tests. Campaign designs are not committed here.
- A design that breaks the schema (a wrong type, a missing required field, an unknown key below the top level) still
  imports, because Foundry's import does not refuse it (section 3). The design sheet then lists each error with its path
  and offers no Start run until the design is fixed.
- **The design checker** is a pure function that returns warnings about a design that parses but will not play as
  written: the thresholds (not starting at 0, out of order, a band with none, a DC increase that drops, a failure point
  at or below the last threshold); ids (duplicates, duplicate option ids, ids and option ids that point at nothing);
  options (an obstacle with fewer than 2 or more than 5, a complication or opportunity with both a check and an
  automatic result or with neither, an opportunity repeated until it succeeds that has no check, a dependence on a named
  option); objectives (an `ipTarget` the smallest party cannot reach with the obstacles offered, a required obstacle
  that can close); a preparation result faked as a degree that has no result; and an Edge Point granted as the run
  opens. `docs/format.md` explains each warning by its code. The design sheet, the GM view and the editor show the
  warnings, and the API returns them so an import workflow can read them back.
- **PF2e Subsystems import:** a pure converter from that module's export format (version 0.8.10) to designs, one for
  each infiltration event in the export, each with notes on what it could not carry over or carried over by an
  assumption. Elements keep their ids as design ids, changed only where an id does not fit the design's id rules or
  would collide with another (and noted). Live progress in the export is ignored, and noted. The Journal sidebar's
  import dialog reads a pasted export or a file, lets the GM pick events, and creates a design journal for each, with an
  "Import notes" page.

## 13. Macro API

On `game.modules.get("pf2e-infiltrator").api`, GM only. Every call acts on the active run unless it names a run journal,
checks every id and option it is given before it writes, calls the same command the GM view's button calls, and rejects
with an error whose code says why. The calls: open the GM view; start a run; begin the infiltration (prep done, with the
start option); end the round; add AP (a pool and an amount, or one of the design's AP reasons); jump to a band; apply a
result (degree, option and PC; no degree for an element with no check; successes out of rollers for a group-scored
complication); grant an Edge Point (library id or new, optionally to a PC); show a card (to all or to listed players);
undo or redo an event; read the current state; check a design (a design journal, a design, or an exported journal);
convert and import a PF2e Subsystems export; estimate feasibility; read the design's JSON Schema; create a design
journal from a design; and create the starter design. `src/api/api.ts` documents each call, its arguments and what it
returns.

## 14. Settings

World settings: the active run (what the GM view's keybinding and the API target by default; set by Start run, not shown
in the settings window); chat cards on or off (on by default); and three for the status strip on player cards: the band
line (on), the party's Edge Points (on), and the visible AP number (off). A change to a strip setting redraws open
cards. One user setting holds the GM view layout (focus or full, section 10).

## 15. Versioning

The design and the run each carry `schemaVersion`. Migrations run in the data models' migration step, so an old exported
design still imports. A change that older versions cannot read is a breaking change under the repository's commit rules.

## 16. Testing

- Vitest against the rules core, with no Foundry: degrees to IP and AP, IP caps, individual tracking, every completion
  type, scaled numbers, bands and DC increases, the floor, jumps, the clock and its overrides, timers, triggers (first
  time, every time, critical failure, round, `onlyIf`), group scoring, Edge Point grant, spend and reveal for each kind,
  preparation results and limits, undo of any entry, replay against a changed design, the design checker, the
  feasibility estimate, the converter, the editing rules, and migrations. The player projections are tested against a
  run with a planted marker in every secret: none may reach a card, the status strip or a public chat card. Every
  free-text field of a design is marked for that, and each player-facing surface is held to an allowlist, the table in
  `tests/rules/secrecy/players-may-see.ts`: a field reaches players only where a row names it.
- Vitest against the pure parts of the other layers: the GM view's and the editor's view models, the chat card rules,
  the Apply model, card naming and ownership, and the API's argument checks.
- Repository tests: the committed JSON Schema matches the schema source, `docs/format.md`'s minimal design imports and
  the document explains every checker warning, every field, setting and card is worded in the language file, and no file
  holds an em dash.
- Foundry-facing code is verified by running it in a throwaway world, with a GM and players, as the repository's
  verification gate requires.

## 17. Phases

Phases 0 to 3 are all built. Phase 0 is its own PR. The stages of phases 1 to 3 in the roadmap
(`docs/plans/2026-12-09-roadmap.md`) are built on one branch and land as one PR, under the plan
`docs/plans/2026-12-09-02-build-out.md`.

- **Phase 0, scaffold.** Project scaffold and CI, as the repository's instructions describe. No spike: the module's own
  Foundry-facing code is checked in a throwaway world as it is built, under the normal verification gate.
- **Phase 1, the acceptance test.** Rules core; documents and Start run; the GM view's run tab; player cards and roll
  links; Edge Points including quick create; complications, opportunities and timers; the preparation tab; chat cards
  and the Apply button; the API calls the import workflow needs (check a design, start a run, grant an Edge Point, read
  the state), the JSON Schema, the format document and the starter design. The reference infiltration is converted from
  its prose design into the JSON format in the campaign's own workspace, not in this repository, imported with Foundry's
  `importFromJSON`, and run end to end in a throwaway world.
- **Phase 2.** The feasibility estimate and its panel (checks, rounds and expected AP for the party size, using the
  planning arithmetic in the skill's `dc-guide.md`, labelled as an estimate), shown in the GM view's Estimate tab, on
  the design sheet and in the editor; the PF2e Subsystems converter and its import dialog; and the rest of the API.
- **Phase 3.** The in-Foundry editor (section 19): an edit mode covering every design field, with the design checker
  live.

## 18. Left to the builder

- File layout inside each layer, class names, and template structure.
- Exact field names and the TypeScript and data model definitions, as long as they carry what section 6 lists.
- How the log is stored for efficient updates (it is an object keyed by event id, section 7).
- Visual styling within Foundry's own theme variables.
- The wording of user-facing strings.

## 19. The editor (phase 3)

The editor is the edit mode section 17 asks for: every design field, with the design checker live.

**Where it lives.** The editor is the edit mode of the `design` page's own sheet. Foundry already gives every journal
page a view mode and an edit mode and a control to switch between them, so the module adds no second window and no
separate "editor" concept. A GM can edit the design. Players never can, even one who owns the journal, and view mode
shows such a player only a notice that the design is the GM's.

**What it writes.** The design page's `system`, and nothing else. There is no draft copy: each committed field change is
one document update, so every open GM view replays the run against the new design at once, exactly as it does after a
re-import. An edit is refused, with the reason shown at the field, when the result would not parse. Each edit also
carries what the form showed at that place; when the stored design has changed there since (another GM, a re-import),
the edit is refused as out of date, and what the GM typed stays in the field beside the reason, to check against the
change and enter again. An edit that only the GM's own earlier commits put out of date, such as a second field of the
same item or a button pressed right after typing, is made at once. The guard sees changes that are stored: two GMs, or a
GM and a re-import, writing inside one update's round trip each write whole top-level fields, so the last write wins.
Any redraw, including one that another GM's edit causes, saves and closes an open rich text editor. Section 10's warning
about "save to library" applies to every edit: a re-import replaces the design, so changes last only if they are also
made in the source file, and the editor says so once, at the top. Foundry's own Export Data gets the edited design back
out.

**One schema source still holds.** The form is not written field by field. It is generated from the same schema that
gives the types, the validation and the JSON Schema: a pure description of the design's fields (kind of control, whether
it is optional, its choices, what kind of element an id field points at) that the interface renders. A new design field
therefore appears in the editor without interface work, and a test fails when a field has no label in the language file.

**Layout.** A navigation column lists the design's parts in the schema's order (overview and clock, start options,
flags, awareness, objectives, obstacles, complications, opportunities, timers, the Edge Point library, preparation) and
the elements in each, with add, duplicate, delete and reorder. Each objective lists its obstacles under it, and an
obstacle that no objective lists stays in the obstacles part. The main column edits the selected part or element:

- text, numbers, toggles and choices as ordinary inputs; GM and player text side by side; rich text where the card shows
  rich text; an image picker for card art;
- lists (check options, thresholds, effects, results by degree) with add, remove and reorder;
- a pointer to another element (an obstacle in an objective, a threshold in a trigger, a library entry in a grant) as a
  choice of the elements that exist, never a typed id;
- a condition as a small builder: pick a kind, fill its fields, and nest `all`, `any` and `not`;
- an effect as a kind plus its fields, in the same way;
- a DC as fixed or level-based with its adjustment, showing the number it resolves to for the current party.

**New values change nothing.** A design is live as soon as it is stored, so a new value starts as one that changes
nothing until the author edits it: a condition that closes or completes something starts as one that never holds, a new
DC override keeps the option's own DC under a condition that never holds, an IP target starts at what its obstacles
offer the smallest party, something that waits for a threshold starts at the highest one, and a change of the clock
starts after every other at the amount in force then. The schema names the rule at the field.

**Ids.** Adding a named element asks for its name, and the element gets an id derived from it, made unique. Renaming an
id is one action that also updates every reference to it, so a rename can never orphan a pointer. Deleting an element
always asks first; one that others point at can be deleted, and the checker then says what points at nothing. A run
refers to elements by id in a log that is never rewritten, so before a rename or a delete the editor shows, for each run
of this design, what its log would lose (events that would point at nothing, results that would no longer know their
option, and that cards already made keep the id of what they show and Edge Points already held keep their restriction
targets), and asks to confirm.

**The checker is live.** Its warnings are listed in a panel that is always visible in edit mode, each one a link to the
element it is about, and marked at that element. The feasibility estimate (section 17) sits beside it and is recomputed
on every change, so an author sees where the thresholds fall as they move them.

**Rules and interface split.** Everything that changes a design is a pure function in the rules core (set a field, add,
duplicate, delete and reorder an element, rename an id with its references, the field description itself), with tests.
The interface only renders the description and calls those functions.

**Not in the editor.** Authoring a run's live state (that is the GM view), editing more than one design at a time, and
undo beyond what the fields themselves give. A blank design is created with the Journal sidebar's "New design" button,
beside Starter Design, and opens in edit mode.
