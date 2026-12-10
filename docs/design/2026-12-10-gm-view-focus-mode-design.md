# GM view focus mode: design

Status: implemented. Date: 2026-12-10. Amends section 10 (GM view) of
`docs/design/2026-12-09-infiltration-module-design.md`, and adds three log events to its section 7. Read that document
first; this one only describes what changes.

Mockup: the Claude Design canvas "Infiltrator GM view focus mode" (https://claude.ai/artifact/24gDFjwWERVVKY337J3FCR,
private to the user). It is clickable and uses the invented example design in `examples/example-infiltration.json`.
Where this document and the mockup disagree on what the view holds or does, this document wins. The mockup's look is
binding as section 5.11 translates it.

Rules sources (never restated from memory): the `pf2e-infiltration` skill reference `core-rules.md`, sections 1 and 4,
which cite GM Core pg. 196 to 199 (Infiltration, https://2e.aonprd.com/Rules.aspx?ID=3059; Obstacles, ID=3062; Awareness
Points, ID=3066).

## 1. Intent

The GM view puts everything on screen at once: the strip with the band track, every objective and obstacle, flags and
opportunities, then nine sections on the right (attention, triggers, timers, Edge Points, has acted, reminders, design
check, log). At the table that is overwhelming. The GM wants to choose what is current and work on that one thing, jump
between items quickly, and see at a glance what is available and what needs attention, without the rest of the interface
until they choose to dig in.

The GM also wants to track checks the design does not have (improvised obstacles) with real successes and failures, and
to always see who has acted this round, who is held up, and who still needs to act.

## 2. Goals, non-goals, anti-goals

Goals:

- A **focus layout** for the Run tab: an always-visible command bar and party bar, a list of everything in the run, and
  one focused item with its controls.
- AP (both pools) and the round are always visible and always one click from a change, whatever is focused.
- Who has acted, who is held up by a complication, and who still needs to act are always visible.
- "Needs you" is the first thing in the list, with a count.
- Improvised checks: a named check the GM creates at the table, with results by degree that are logged, counted and
  undoable like any other.
- Today's two-column layout stays available as **Full view**, with only the additions in 5.7.

Non-goals:

- The Preparation and Estimate tabs. They keep their current layout. Focus mode is the Run tab only.
- Player cards, chat cards and the design editor.
- Player-facing cards for improvised checks. They are a GM bookkeeping tool.
- New automation. Every change is still the GM's click.

Anti-goals (a failure even if it works):

- Any control that changes AP or the round ending up out of view, behind a menu, or one click further away than today.
- The focus pane changing on its own while the GM is working in it (for example because a complication triggered).
- Any table action taking more than one extra click compared with today (the extra click being the choice of item).
- A control that exists in Full view having no home in focus mode.

## 3. Constraints

- Everything in `AGENTS.md`: ApplicationV2 and v14 APIs only, rules logic free of Foundry, every string in the language
  file, no em dashes, readable in Foundry's light and dark themes.
- The GM view opens at most of the browser window, no smaller than 1000 by 640 (`src/ui/gm-view/window-size.ts`). The
  focus layout must work at that size.
- The current design rule "Nothing that changes a count is inside a collapsed panel" (module design section 10) is
  narrowed by this design: see section 6.
- Stored data is versioned: the three new log events bump the run schema version with a migration (section 5.8).

## 4. Approaches considered

1. **List and focus pane (chosen).** A list of every item on the left, one focused item on the right, and the counts
   that must never move (AP, round, party) in fixed bars across the top. It is the master-detail pattern GMs already use
   in Foundry's own sidebars and sheets. It shows what needs the GM without showing how to resolve all of it at once.
2. **Collapsible sections in today's two columns.** Cheapest to build, but the window stays busy, the GM still scrolls
   to hunt, and anything collapsed is one click further away with no sense of what changed inside it. Rejected.
3. **A tab per section (Obstacles, Complications, Edge Points, Log).** Tidy, but it hides "Needs you" behind whichever
   tab is not open, and switching tabs loses the GM's place. Rejected.
4. **Pop-out windows per obstacle.** Lets the GM arrange their own screen, but means juggling Foundry windows
   mid-session and keeping them in sync. Rejected.

## 5. The design

### 5.1 Layout

```
┌ Infiltration: <run>   [Run] [Preparation] [Estimate]                     Layout: [Focus] [Full view] ┐
├ (failure or success banner, when set)                                                               ┤
├ Band Uneasy DC+1 │ Visible AP [-] 4 [+] │ Hidden AP [-] 2 [+] │ Total 6/14 ▮▮▮▯ │ Round 3 [End round] │
│   next +1 AP [Pause] │ [Jump to Roused (+4 AP)] │ AP reasons: [Fight breaks out] [Body found] (bar) │
├ Party: [Kess: held by A Curious Porter] [Orrin: acted] [Talia: to act] [Bram: to act]  2 to act      │
│   New: [Good EP] [Poisoned EP] [Improvised check]   Players see: 4 cards [Manage]       (party bar)   │
├──────────────────────────┬──────────────────────────────────────────────────────────────────────────┤
│ NEEDS YOU (2)            │ Reach the ledger                                                         │
│  A Curious Porter        │ The Night Clerks          [Individual] [Open]   [Show to players]        │
│  Watch Sergeant (fired)  │ Rolling: [Kess 2/2 done] [Orrin 1/2] [Talia 0/2] [Bram 0/2]              │
│ REACH THE LEDGER 3/8 IP  │ Option:  [Deception DC 22] [Diplomacy DC 20] [Stealth DC 24 twist]       │
│ ▸The Night Clerks        │ [Crit success +2 IP] [Success +1 IP] [Failure +1 AP] [Crit failure +2 AP]│
│  The Counting Floor 2/4  │ GM text...                                                               │
│  The Strongroom Door lock│ ▸ Results as written, player text and twists                             │
│ ...                      │                                                                          │
└──────────────────────────┴──────────────────────────────────────────────────────────────────────────┘
```

The command bar and party bar never scroll. The list and the focus pane scroll on their own. At the smallest window the
command bar wraps onto a second line rather than hiding anything.

### 5.2 Command bar (always visible)

The band name and the DC increase in force; visible AP and hidden AP, each with minus and plus; the total against the
failure point with a compact track (bands as segments, hidden AP drawn differently from visible, so colour is not the
only cue); the round, End round, what the next End round adds, and Pause or Resume; the jump button naming its band and
the AP it adds; and the design's AP reasons as one-click buttons, as today (they change AP, so they never go behind a
menu). The failure and success banners sit above the bar when set, collapsible as today.

Clicking the band name focuses the **Awareness** item (5.5), which holds what does not fit the bar: band and threshold
GM texts, and the full track with each threshold's DC increase, its reached mark and its first-time complications.

### 5.3 Party bar (always visible)

One chip per party member with a status in words: **To act**, **Acted**, or **Held by <complication>** (the existing
`blockedBy` model). Clicking a chip toggles "has acted" as today. A count of who is still to act. End round clears "has
acted" as today.

Also on this bar, because they are needed at any moment:

- **New** buttons, always visible: Good Edge Point, Poisoned Edge Point, Improvised check. Each opens today's tiny quick
  create form (name focused, Enter creates) in its own small dialog, as today, so the focused item does not change. They
  are buttons and not a menu because a poisoned Edge Point can add hidden AP, and today they are one click.
- **Players see: N cards** with Manage, which focuses the **Shown to players** item.
- The "no party" notice, when there is no party, since it affects everything below.

### 5.4 The list

A `nav` down the left, one button per item, grouped. Each row shows the item's name and its state in words (for example
"Group, 2 / 4 IP", "Locked: needs Strongroom Key", "Timer, 3 rounds left"). The focused row is marked with
`aria-current` and a visible outline. Groups, in order:

1. **Needs you**, with its count: today's "Needs attention" entries (triggered complications, fired timers, orphaned
   events after a re-import). Hidden when empty, replaced by a quiet "Nothing waits" line.
2. **One group per objective**, in the design's order, headed by its name and progress. The heading is itself an item
   (the objective's focus, 5.5). Rows are its obstacles in order. A complete objective's group starts collapsed to its
   heading. A hidden objective's heading is dimmed, as today.
3. **Opportunities**, with availability.
4. **Complications**: every complication, with its state (idle, waiting, resolved). Waiting ones also appear in Needs
   you.
5. **Improvised**: each improvised check with its tally ("1 success, 1 failure"), then "New improvised check".
6. **Run**: Awareness, Edge Points (count held), Timers (count running), Flags, Shown to players, Design check (count of
   warnings), and Log (with the reminder count when there are reminders).

Collapsing a group hides only rows, never a count-changing control that has no other home: every count-changing control
lives in a bar or in a focus pane, not in the list.

### 5.5 The focus pane: where every Full view control goes

| Full view control (module design section 10)                                                                                                                                                   | Focus mode home                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Failure and success banners                                                                                                                                                                    | Above the command bar                                                                    |
| Round, End round, Pause, next End round                                                                                                                                                        | Command bar                                                                              |
| Visible and hidden AP with minus and plus, total                                                                                                                                               | Command bar                                                                              |
| Band, DC increase, jump, AP reasons                                                                                                                                                            | Command bar                                                                              |
| Band and threshold GM text, full track with first-time complications                                                                                                                           | Awareness focus                                                                          |
| "Players see" with Hide                                                                                                                                                                        | Party bar summary; Shown to players focus has the list and Hide                          |
| Has acted per PC                                                                                                                                                                               | Party bar                                                                                |
| New Good EP, New Poisoned EP                                                                                                                                                                   | Party bar New buttons; also in the Edge Points focus                                     |
| Objective progress, hidden heading toggle, Mark complete, off-card progress counter                                                                                                            | Objective focus                                                                          |
| Obstacle state, IP with minus and plus, Mark overcome, four results, option chips, owed option-effect chips, show to players, PC chips with finished and held marks, gate flag toggle in place | Obstacle focus                                                                           |
| Opportunity availability and results                                                                                                                                                           | Opportunity focus                                                                        |
| Needs attention entries (PC picker, options, results or successes picker, Dismiss; timer Apply and Dismiss; orphan Undo)                                                                       | Needs you rows, each with its own focus                                                  |
| Trigger a complication by hand                                                                                                                                                                 | Complication focus (Trigger)                                                             |
| Start a timer by hand, active timers with Cancel                                                                                                                                               | Timers focus                                                                             |
| Edge Points: truth, holder, Spend, Reveal, follow-up, meant for; library grant                                                                                                                 | Edge Points focus; an obstacle or complication focus also lists Edge Points meant for it |
| Flags                                                                                                                                                                                          | Flags focus; gate flags also in place on a locked obstacle                               |
| Reminders                                                                                                                                                                                      | Top of the Log focus                                                                     |
| Design check                                                                                                                                                                                   | Design check focus                                                                       |
| Log with Undo, Redo and tags                                                                                                                                                                   | Log focus                                                                                |

Each focus pane leads with the item's name, kind and state, then its controls in the order the GM uses them (who rolls,
which option, the result), then the GM text. Long text (results as written, player text, twists) sits in a closed
`details` element below the controls. The result buttons say what each degree does ("+1 IP"), with the existing icons so
colour is never the only cue. A locked, closed or unavailable item's results look subdued and stay enabled, as today.

### 5.6 Selection behaviour

- **On open:** the first Needs you item; else the first open obstacle of the first incomplete objective; else the Log.
- **Kept across renders:** the focused item is kept by its kind and id while the run changes. If it no longer exists (a
  re-import removed it), the pane says so and offers the item the rules above would pick.
- **Never stolen:** a new Needs you entry changes the list and its count, never the focus.
- **After resolving a Needs you item from its own focus:** focus moves to the next Needs you item; with none, back to
  the item that was focused before it.
- The focused item and the collapsed groups are per window and not stored. The layout choice (Focus or Full view) is
  remembered per user.

### 5.7 Full view

Today's Run tab behind the Layout toggle in the title row. The toggle shows on the Run tab only, since the layout
changes nothing on Preparation or Estimate. Focus is the default for a user who has not chosen. Full view changes only
so that nothing new is focus-only: it gains an Improvised section in the right column (each check with its tally, PC
chips, result buttons, edit and remove) and a New improvised check button beside New Good EP and New Poisoned EP.
Marking a PC as having acted (5.9) applies in both layouts.

### 5.8 Improvised checks

A check the design does not have, created by the GM at the table: "Bribe the lamplighter".

- **What the GM sets:** a name (required); what it counts toward, either an objective whose completion counts IP
  (`ipTarget`) or nothing (a tally only); and what each degree does. The defaults are the obstacle results from
  `core-rules.md` section 1 (GM Core, ID=3062 and ID=3066): critical success 2 IP, success 1 IP, failure 1 AP, critical
  failure 2 AP. The GM can change them, including to 0 AP for a failure that would not cause a disruption, which the
  same rules allow (`core-rules.md` section 4). IP goes only to an objective; with "tally only" the IP fields are not
  offered.
- **Results:** the four result buttons with a PC picker, as on an individual obstacle. The PC is optional.
- **Log events** (run log, module design section 7):
  - `improvisedCheck`: the check's id, name, optional objective, and the per-degree effects. The same id again replaces
    the definition (a rename or a change of effects).
  - `improvisedResult`: the check's id, the degree, and the optional PC.
  - `improvisedCheckRemoved`: the check's id. It leaves the list and takes no more results. Results already logged stay
    in the log and keep what they did; undo the results themselves to take that back. A later `improvisedCheck` with the
    same id brings it back.
  - Replay applies a result with the definition in force at that point in the log, so a later edit never rewrites
    earlier results.
- **What a result does:** IP is added to the objective's off-card progress (the same ledger `adjustProgress` uses, so it
  counts toward an `ipTarget`). AP is gained as an obstacle result's AP is, so thresholds, bands and first-time
  complications follow as they would for any obstacle failure. The tally (successes and failures by degree) is derived
  from the log.
- **Undo, chat, players:** results and definitions undo and redo like any event. An improvised result posts no chat card
  of its own; what it causes (a band change) posts as usual. Improvised checks have no player card.
- **Versioning:** the new event kinds change what a run's stored log may contain, so the run schema version is bumped
  with a migration and its test (`src/rules/migrations.ts`). Older module versions cannot read a run that has these
  events, so the PR is marked breaking (`feat!` with a `BREAKING CHANGE:` footer).

### 5.9 A result marks the PC as having acted

Attempting an obstacle, complication or opportunity takes that PC's turn (`core-rules.md` section 1, GM Core ID=3059).
So during the infiltration, applying a result that names a PC (from the GM view in either layout, or from a chat card's
Apply) also marks that PC as having acted. An improvised check stands in for an obstacle, so its results mark the PC
too. "Has acted" is stored beside the log, not in it, so undoing the result does not unmark the PC; the GM clicks the
chip. Preparation results do not mark anyone: preparation has no rounds.

### 5.10 Keyboard and accessibility

- The list is one tab stop: Up and Down move between rows, Home and End jump, Enter or Space focuses the item (the pane
  does not change on every arrow press). Groups collapse and expand from their heading.
- Every control is a real `button`, `select` or `input` with a label; icon-only buttons have an `aria-label`.
- No global key handlers. A Foundry keybinding for "next item that needs you" is left to the builder (section 8).

### 5.11 Look

The mockup's look, translated to Foundry's semantic theme variables (its own palette and font are not carried over).
These apply in focus mode only; Full view keeps its dense look.

- **Bars:** the command bar and the party bar sit on a faint panel tint with a rule under each. Each group in the
  command bar is set off by a vertical rule, its label small and uppercase, its value large and bold. End round is the
  one filled, accent-coloured button.
- **Party chips:** the status reads at a glance without colour alone: To act has an accent outline, Acted is faded with
  a check, Held has a dashed warning outline with a ban icon.
- **List:** on its own faint panel tint. Group titles are small uppercase labels with the count at the right, and the
  Needs you title is bold with a warning-coloured marker while it has entries (warning colour marks borders, icons and
  markers, never text, since it is too light to read on the light theme). Rows are borderless, two lines each (the name,
  then its state small and muted). The focused row has a raised background and an accent outline.
- **Pane:** generous padding and space between blocks. A small uppercase line names the kind and where it sits (for an
  obstacle, its objective). The item's name is a large heading on its own line, with its tags and controls below.
- **Result buttons:** a row of four equal, tall buttons. The degree's icon and name are bold on the first line, with the
  degree colour on the button's edge and icon, and the effect ("+1 IP") is a smaller, muted second line.
- **Text:** the GM text reads at body size with comfortable line height and a readable measure.

## 6. Changes to the module design document

In the same PR as the implementation:

- Section 10: describe the two layouts. Replace "Nothing that changes a count is inside a collapsed panel" with: the AP
  pools, the round and its controls, and the party's has-acted state are always visible in both layouts; in focus mode
  every other count-changing control is in the focused item's pane, one click from the list.
- Section 7: add the three improvised events. Section 8: how an improvised result applies. Section 13: add improvised
  checks to the macro API if the builder exposes them (section 8 below).

## 7. Verification

- Unit tests for the pure parts: the list model (groups, order, row states, counts), the selection rules in 5.6, the
  party statuses, the improvised events in the reducer (definitions, edits, replay order, undo, IP to off-card progress,
  AP through the normal gain path), and the run migration.
- In the dev world, both themes, at 1000 by 640 and at a large window: every row in 5.5 reachable and working, the
  command and party bars never scrolling away, focus never stolen by a triggered complication, a result marking the PC,
  an improvised check created from the party bar, resolved, edited and removed in both layouts, and Full view otherwise
  unchanged. Screenshots of each layout and theme.

## 8. Left to the builder

- How the window is split into ApplicationV2 parts, so that a change of focus re-renders only the pane and the list's
  marker.
- Where the user's layout choice is kept (a user-scoped setting or a user flag), following Foundry convention.
- Whether the macro API gets improvised check calls, matching how the other GM view commands are exposed.
- Whether to register a "next item that needs you" keybinding, unbound by default.
- The exact shape of the improvised event payloads within the rules above, and generating the check's id.
- Visual details within the mockup's direction, using Foundry's theme variables only (as the stylesheet does today).

## 9. Calls made in writing this, for the user to check

The user set the goal and left the approach to UX judgement. These were decided without asking:

- Focus is the default layout; Full view is one click away and remembered per user.
- AP reasons and the New Edge Point and New improvised check buttons stay one-click buttons, never menus.
- Every complete objective's group starts collapsed in the list.
- A result that names a PC marks that PC as having acted, in both layouts; undo does not unmark.
- After resolving a Needs you item, focus moves to the next one; a new Needs you entry never moves focus.
- Improvised checks can be edited and removed; removing one keeps the results it already logged.
- Full view gains the improvised checks, so nothing new is focus-only.
