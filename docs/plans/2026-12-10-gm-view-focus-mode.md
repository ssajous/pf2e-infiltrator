# GM view focus mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the GM view a focus layout (always-visible command and party bars, a list of everything, one focused
item) beside today's layout as Full view, and add improvised checks and automatic "has acted" marking.

**Architecture:** Rules first: three new log events and their replay live in `src/rules` with no Foundry, and a pure
helper decides when a result marks a PC as having acted. The interface adds four ApplicationV2 parts (`layout`,
`command`, `list`, `focus`) chosen per layout by `_configureRenderParts`, drawn from pure models and the existing
partials, so the focus pane and Full view share one template per element.

**Tech Stack:** TypeScript, Zod, Handlebars templates, Foundry VTT v14 ApplicationV2, Vitest.

**Spec:** `docs/design/2026-12-10-gm-view-focus-mode-design.md`, which amends
`docs/design/2026-12-09-infiltration-module-design.md`. Read both.

## Global Constraints

- Foundry VTT v14 and pf2e 8.x; ApplicationV2 and v14 APIs only; no v13 compatibility code.
- Rules logic (IP and AP math, replay, who acted) has no Foundry or pf2e globals and is tested with Vitest.
- PF2e numbers are cited, never restated from memory: improvised defaults are `CORE_RESULTS`
  (`src/rules/core-results.ts`, GM Core pg. 196 to 199, https://2e.aonprd.com/Rules.aspx?ID=3059).
- Every user-facing string is in `public/lang/en.json`, read through Foundry's i18n.
- No em dashes anywhere (`tests/no-em-dash.test.ts`).
- Readable in Foundry's light and dark themes, using only Foundry's semantic theme variables (as the stylesheet does).
- Works at the GM view's smallest size, 1000 by 640 (`src/ui/gm-view/window-size.ts`).
- Stored data change: the run schema version is bumped with a migration and its test.
- Branch `feat/gm-view-focus-mode`; conventional commits; the PR title is
  `feat(gm-view)!: add focus mode and improvised checks` with a `BREAKING CHANGE:` footer (older versions cannot read a
  run that holds improvised events).
- Verification gate before review and on the final state: `npm run typecheck`, `npm run lint`, `npm run format:check`,
  `npm test`, `npm run build`, `git diff --check`, plus a live check in the dev world (Task 7).

## Review Focus

- A re-import that removes an improvised check's objective: the check keeps its tally and adds no IP; it is not an
  orphan (Task 1 test "a check whose objective the design lost keeps its tally and adds no IP").
- Undoing an improvised definition that has results after it: those results are declined and the tally drops; redoing it
  brings them back (Task 1 test "undoing the definition declines its results").
- Two quick result clicks for different PCs: both PCs end up marked, because the acted list is worked out inside the
  write queue from the stored run (Task 2 test "two appended results mark both PCs").
- The focused item disappears (re-import, or an attention entry resolved elsewhere): the pane says so and offers the
  rules' pick, and nothing throws (Task 5 test "a focused obstacle the design lost is reported lost").
- No party: the party bar shows the notice, the improvised form and result buttons work without a PC (Task 4 test "with
  no party the party bar shows the notice and no chips"; Task 3 test "a result without a PC is accepted").

---

### Task 1: Improvised check events and replay

**Files:**

- Create: `src/rules/schema/improvised.ts`, `src/rules/reducer/improvised.ts`, `tests/rules/reducer/improvised.test.ts`
- Modify: `src/rules/schema/events.ts` (`eventKinds`), `src/rules/events.ts` (builders), `src/rules/reducer/replay.ts`
  (`Ledger`, `openLedger`), `src/rules/reducer/handlers.ts` (`applyEvent`, move the body of `adjustProgress` into
  `progress.ts`), `src/rules/reducer/progress.ts`, `src/rules/reducer/orphans.ts` (`referencesOf`),
  `src/rules/reducer/state.ts` (`RunState`), `src/rules/reducer/view.ts`, `src/rules/reducer/recorded-while.ts` if its
  `switch` needs the kinds, `src/rules/migrations.ts` (`RUN_MIGRATIONS`), `tests/rules/migrations.test.ts`,
  `tests/rules/reducer/helpers.ts` (step builders), `public/lang/en.json` (`GmView.Event.*` lines for the three kinds),
  `src/ui/gm-view/models/details.ts` if log wording needs the new fields.

**Interfaces:**

- Produces:
  - `improvisedEffectsSchema`: a strict object keyed by the four degrees, each `{ ip: count, ap: count }`, defaulting to
    `CORE_RESULTS`. `type ImprovisedEffects = Record<Degree, { ip: number; ap: number }>`.
  - Event kinds:
    `improvisedCheck: { check: foundryIdSchema, name: nameSchema, objective: idSchema.optional(), effects: improvisedEffectsSchema }`,
    `improvisedResult: { check: foundryIdSchema, degree: degreeSchema, pc: foundryIdSchema.optional() }`,
    `improvisedCheckRemoved: { check: foundryIdSchema }`.
  - `Fields` exported from `src/rules/events.ts` if it is not already. Builders there:
    `improvisedCheckEvent(stamp, fields: Fields<'improvisedCheck'>)`,
    `improvisedResultEvent(stamp, fields: Fields<'improvisedResult'>)`,
    `improvisedCheckRemovedEvent(stamp, check: string)`.
  - `addOffCard(replay: Replay, objective: string, amount: number): void` in `progress.ts`, used by `adjustProgress` and
    the improvised result.
  - `RunState.improvised: ImprovisedState[]` in creation order,
    `ImprovisedState = { id: string; name: string; objective?: string; effects: ImprovisedEffects; removed: boolean; tally: Record<Degree, number> }`.

- [ ] **Step 1: Write the failing tests** in `tests/rules/reducer/improvised.test.ts`, using `play` and the helpers'
      design with an `ipTarget` objective, and step builders `improvisedCheck`, `improvisedResult`,
      `improvisedCheckRemoved` added to `tests/rules/reducer/helpers.ts`:
  - "a success adds its IP to the objective's off-card progress": success then critical success on a check pointed at
    the objective, so `state.objectives[o].offCard === 3`.
  - "a failure adds visible AP as an obstacle failure does": failure then critical failure, so `state.ap.visible === 3`
    and `state.ap.hidden === 0`; the same failure on an obstacle reaches the same threshold (`awareness.threshold` equal
    for both logs).
  - "a tally-only check adds no IP": no objective, success, so every objective's `offCard === 0` and the check's
    `tally.success === 1`.
  - "a later edit does not change earlier results": define (success ip 1), success, redefine the same id (success ip 3),
    success, so `offCard === 4` and `name` is the second definition's.
  - "results on a removed check are declined, earlier results stand": success, remove, success, so `offCard === 1`, the
    last log entry is `declined`, and `improvised[0].removed === true`.
  - "undoing the definition declines its results": define, success, then `undo(log, 'e1')`, so the result entry is
    `declined` and `improvised` is empty; without the undo `tally.success === 1`.
  - "a check whose objective the design lost keeps its tally and adds no IP": define pointed at an id the design does
    not have, success, so no entry is `missing`, `tally.success === 1`, no `offCard` change.
- [ ] **Step 2: Run them to see them fail.** Run: `npx vitest run tests/rules/reducer/improvised.test.ts`. Expected:
      FAIL (builders not defined).
- [ ] **Step 3: Implement** the schema, events, builders, ledger (`improvised: Map<string, ImprovisedState>`), and
      handlers in `src/rules/reducer/improvised.ts`: `defineImprovised(event, replay): void` (sets or replaces the
      definition and clears `removed`), `removeImprovised(event, replay): typeof DECLINED | void` (declined when the
      check is missing or already removed), `improvisedResult(event, replay): typeof DECLINED | void` (declined when
      missing or removed; IP through `addOffCard` only when the design has the objective; AP through
      `changeAp(replay, 'visible', ap)`; tally plus one). `referencesOf` returns no references for all three, so none is
      ever an orphan. `view.ts` copies the map to `RunState.improvised`.
- [ ] **Step 4: Bump the run schema.** Append one migration to `RUN_MIGRATIONS` that returns the run unchanged (the bump
      is what stops older versions reading a run with improvised events; say so in its comment). In
      `tests/rules/migrations.test.ts`, add "a version 1 run migrates to version 2 unchanged" and "a run holding
      improvised events parses".
- [ ] **Step 5: Add the log lines** `GmView.Event.improvisedCheck`, `improvisedResult`, `improvisedCheckRemoved` in
      `en.json`, worded like their neighbours, and whatever `details.ts` needs so `tests/ui/gm-view/wording*.test.ts`
      pass.
- [ ] **Step 6: Run the tests.** Run:
      `npx vitest run tests/rules tests/ui/gm-view/wording.test.ts     tests/ui/gm-view/wording-strings.test.ts`.
      Expected: PASS.
- [ ] **Step 7: Commit** `feat(rules)!: add improvised check events` with a `BREAKING CHANGE:` footer.

### Task 2: A result marks the acting PC

**Files:**

- Create: `src/rules/acting.ts`, `tests/rules/acting.test.ts`
- Modify: `src/foundry/has-acted.ts`, `src/foundry/run-store.ts` (`appendEvent`), `tests/foundry/run-store.test.ts`

**Interfaces:**

- Consumes: `improvisedResult` from Task 1.
- Produces: `actingPc(event: LogEvent): string | undefined` (the `pc` of `result`, `complicationResolved`,
  `opportunityResult` and `improvisedResult`; undefined for every other kind), with the rules citation (`core-rules.md`
  section 1, GM Core https://2e.aonprd.com/Rules.aspx?ID=3059: attempting takes that PC's turn).
  `hasActedAfter(phase: Phase, hasActed: readonly string[], event: LogEvent): string[] | undefined` in `has-acted.ts`:
  the list with the acting PC added through `withActed`, or undefined when nothing changes (preparation phase, no acting
  PC, or already marked).

- [ ] **Step 1: Write the failing tests.** `tests/rules/acting.test.ts`: each of the four kinds with a `pc` returns it;
      `adjustAp`, `preparationResult` and a `result` without `pc` return undefined. In
      `tests/foundry/run-store.test.ts`, `describe('hasActedAfter')`: infiltration plus a result for `pc2` on `['pc1']`
      gives `['pc1', 'pc2']`; preparation gives undefined; `pc1` already marked gives undefined. "two appended results
      mark both PCs": with the existing slow run page harness, two `appendEvent` calls for `pc1` and `pc2` started
      together leave `hasActed` `['pc1', 'pc2']`.
- [ ] **Step 2: Run them to see them fail.** Run:
      `npx vitest run tests/rules/acting.test.ts     tests/foundry/run-store.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Inside `appendEvent`'s write queue, after building the event, compute
      `hasActedAfter(before.view.state.phase, stored.run.hasActed, event)` and add it to the update's fields unless
      `alongside.hasActed` is given (End round's clearing wins). Every caller (GM view, chat Apply, API) gets it for
      free.
- [ ] **Step 4: Run the tests.** Same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(gm-view): mark a pc as acted when their result is applied`.

### Task 3: Improvised checks in Full view

**Files:**

- Create: `src/ui/gm-view/models/improvised.ts`, `src/ui/gm-view/actions/improvised.ts`,
  `src/ui/gm-view/improvised-form.ts`, `public/templates/gm-view/improvised.hbs`,
  `public/templates/gm-view/improvised-form.hbs`, `tests/ui/gm-view/improvised.test.ts`
- Modify: `src/foundry/commands.ts`, `src/ui/gm-view/actions/index.ts`, `src/ui/gm-view/parts.ts` (`rightContext`),
  `src/ui/gm-view/part-partials.ts` (`right`), `public/templates/gm-view/right.hbs`,
  `public/templates/gm-view/edge-points.hbs` (the New buttons row), `src/ui/gm-view/models/jump-bar.ts`,
  `public/lang/en.json` (`GmView.Improvised.*`), `public/styles/pf2e-infiltrator.css`

**Interfaces:**

- Consumes: Task 1 builders and `RunState.improvised`.
- Produces:
  - `createImprovisedCheck(runPage, fields: Fields<'improvisedCheck'>)`,
    `resolveImprovised(runPage, fields: Fields<'improvisedResult'>)`, `removeImprovisedCheck(runPage, check: string)` in
    `commands.ts`, each `Appended`.
  - `improvisedModel(input: GmViewInput): ImprovisedRow[]`, rows for checks not removed:
    `{ id, name, objectiveName?, tally: { successes: number; failures: number }, effects: ImprovisedEffects, pcs: PcChip[] }`,
    PC picks read from `input.pickedPcs` keyed by the check id.
  - `improvisedFormFields(form: Record<string, unknown>, id: string): Fields<'improvisedCheck'> | undefined` (undefined
    without a name; empty objective means tally only).
  - `askImprovisedCheck(design: Design, existing?: ImprovisedState): Promise<Fields<'improvisedCheck'> | undefined>`
    with `DialogV2.input`, as `askQuickEdgePoint` does: name autofocused and required, an objective select listing the
    design's `ipTarget` objectives plus "Tally only", and IP and AP inputs per degree prefilled from `existing` or
    `CORE_RESULTS`. A new check's id is `foundry.utils.randomID()`.
  - Actions `newImprovisedCheck`, `editImprovisedCheck` (`data-check`), `improvisedResult` (`data-check`, `data-degree`,
    PC from the pick), `removeImprovisedCheck` (`data-check`, confirms with `DialogV2.confirm`). PC chips reuse the
    existing `pickPc` action with the check id as the element.

- [ ] **Step 1: Write the failing tests** in `tests/ui/gm-view/improvised.test.ts`: `improvisedModel` lists checks in
      creation order, leaves out removed ones, counts critical successes with successes; `improvisedFormFields` returns
      undefined without a name, turns an empty objective into none, and reads the eight numbers; "a result without a PC
      is accepted" (the model's result buttons are enabled with no pick); a render of the right part with
      `tests/ui/gm-view/render.ts` shows the Improvised section with each check's name and tally and a New improvised
      check button next to the two New Edge Point buttons.
- [ ] **Step 2: Run them to see them fail.** Run: `npx vitest run tests/ui/gm-view/improvised.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the model, form, commands, actions, partial (name, tally, PC chips, the `degrees.hbs`
      buttons labelled with each degree's effect, Edit and Remove) and the right column section `gm-improvised`, plus a
      jump bar stop `improvised` with its count.
- [ ] **Step 4: Run the tests.** Run: `npx vitest run tests/ui`. Expected: PASS, including `part-partials.test.ts`.
- [ ] **Step 5: Commit** `feat(gm-view): track improvised checks`.

### Task 4: Command bar and party bar

**Files:**

- Create: `public/templates/gm-view/command.hbs`, `src/ui/gm-view/models/party-bar.ts`,
  `tests/ui/gm-view/command.test.ts`
- Modify: `src/ui/gm-view/models/party.ts` (`hasActedModel`), `src/ui/gm-view/parts.ts` (`commandContext`, sharing
  `stripContext`'s pieces), `src/ui/gm-view/part-partials.ts`, `public/lang/en.json` (`GmView.Party.*`),
  `public/styles/pf2e-infiltrator.css`

**Interfaces:**

- Consumes: `stripModel`, `shownCardsModel`, `hasActedModel`, the existing actions `adjustAp`, `endRound`,
  `togglePause`, `jump`, `apReason`, `toggleHasActed`, `newEdgePoint`, and Task 3's `newImprovisedCheck`.
- Produces: `hasActedModel` rows gain `status: 'toAct' | 'acted' | 'held'` (held when `blocked`).
  `partyBarModel(input: GmViewInput): { members: ReturnType<typeof hasActedModel>; toAct: number; shownCount: number; noParty: boolean }`.
  `PART_CONTEXTS.command`. The band name and Manage buttons use the `focusItem` action with `data-key="awareness"` and
  `data-key="shown"` (handled in Task 6).

- [ ] **Step 1: Write the failing tests** in `tests/ui/gm-view/command.test.ts`: `hasActedModel` gives `held` for a PC a
      waiting complication blocks, `acted` for one in `hasActed`, else `toAct`; `partyBarModel.toAct` counts only
      `toAct`; "with no party the party bar shows the notice and no chips"; a render of the `command` part shows the
      minus and plus for both pools, End round, Pause, the jump button, every design AP reason as its own button with
      `data-action="apReason"` and no `select` element, one chip per PC with its status words, the three New buttons,
      and "Players see" with the shown count.
- [ ] **Step 2: Run them to see them fail.** Run: `npx vitest run tests/ui/gm-view/command.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the models, `commandContext` and `command.hbs`: the failure and success banners (as in
      `strip.hbs`, `data-banner` so `#keepBannersOpen` keeps working), then one wrapping row for band, pools, total with
      a compact track (hidden AP drawn as a pattern, not a colour alone), round, End round, next clock, pause, jump and
      reasons, then the party row. Reuse `strip.hbs` markup by moving shared pieces into a partial only if a piece
      appears in both unchanged.
- [ ] **Step 4: Run the tests.** Run: `npx vitest run tests/ui`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(gm-view): add the command and party bars`.

### Task 5: Focus list and selection rules

**Files:**

- Create: `src/ui/gm-view/models/focus.ts`, `tests/ui/gm-view/focus.test.ts`

**Interfaces:**

- Consumes: `GmViewInput`, `RunState` (attention, orphans, objectives, obstacles, opportunities, complications, timers,
  edgePoints, improvised), the design's order.
- Produces:
  - `type FocusKind = 'complication' | 'timer' | 'orphan' | 'objective' | 'obstacle' | 'opportunity' | 'improvised' | 'awareness' | 'edgePoints' | 'timers' | 'flags' | 'shown' | 'designCheck' | 'log'`.
  - `interface FocusKey { kind: FocusKind; id?: string }`, `focusKeyText(key: FocusKey): string` (`kind` or `kind:id`)
    and `parseFocusKey(text: string): FocusKey | undefined`.
  - `interface FocusRow { key: string; kind: FocusKind; id?: string; name: string; status: string; current: boolean; detail: Record<string, string | number> }`;
    `status` is the state's own token (an obstacle's `status`, `waiting`, `fired`, `running`, `available`), worded later
    in `parts.ts`.
  - `interface FocusGroup { id: string; heading?: FocusRow; count?: number; collapsed: boolean; rows: FocusRow[]; adds?: 'newImprovisedCheck' }`.
  - `focusGroups(input: GmViewInput, focused: FocusKey, collapsedToggles: ReadonlySet<string>): FocusGroup[]`, groups in
    this order: `needs` (attention items then orphans; left out when empty), one `objective:<id>` per objective in
    design order (heading row is the objective; complete ones collapsed unless toggled), `opportunities`,
    `complications` (every complication), `improvised` (checks not removed; the group carries
    `adds: 'newImprovisedCheck'` so the list draws that button after its rows), `run` (awareness, edgePoints, timers,
    flags, shown, designCheck, log).
  - `initialFocus(input: GmViewInput): FocusKey`: first needs item, else the first open obstacle of the first incomplete
    objective, else `{ kind: 'log' }`.
  - `resolveFocus(input: GmViewInput, wanted: FocusKey | undefined): { key: FocusKey; lost: boolean }`: `wanted` if it
    still exists, else `initialFocus` with `lost: true` (`lost: false` when `wanted` is undefined).
  - `focusAfterResolve(input: GmViewInput, previous: FocusKey | undefined): FocusKey`: the first needs item, else
    `previous` if it exists, else `initialFocus`.

- [ ] **Step 1: Write the failing tests** with the example design (`tests/ui/gm-view/helpers.ts`): group order with and
      without a waiting complication; objectives in design order; a complete objective collapsed and expanded by a
      toggle; a triggered complication in both `needs` and `complications`; `initialFocus` picks the waiting
      complication, and without one the first open obstacle; "a focused obstacle the design lost is reported lost"; "a
      new needs entry does not move the focus" (`resolveFocus` keeps an obstacle after a trigger); `focusAfterResolve`
      with two waiting gives the other one and with none gives `previous`; `parseFocusKey` round trips every kind and
      rejects an unknown one.
- [ ] **Step 2: Run them to see them fail.** Run: `npx vitest run tests/ui/gm-view/focus.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `focus.ts`.
- [ ] **Step 4: Run the tests.** Same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(gm-view): add the focus list model`.

### Task 6: Focus layout in the window

**Files:**

- Create: `public/templates/gm-view/layout.hbs`, `public/templates/gm-view/list.hbs`,
  `public/templates/gm-view/focus.hbs`, `src/ui/gm-view/actions/focus.ts`, `tests/ui/gm-view/focus-render.test.ts`
- Modify: `src/ui/gm-view/gm-view.ts`, `src/ui/gm-view/models/input.ts`, `src/ui/gm-view/parts.ts` (extract the per-item
  builders now inline in `leftContext` and `rightContext` so `focusContext` uses the same ones),
  `src/ui/gm-view/part-partials.ts`, `src/ui/gm-view/actions/index.ts`, `src/ui/gm-view/actions/attention.ts` and the
  other actions that resolve a needs item, `src/foundry/settings.ts`, `tests/ui/gm-view/helpers.ts` (`inputOf`),
  `public/styles/pf2e-infiltrator.css`, `public/lang/en.json` (`GmView.Layout.*`, `GmView.Focus.*`)

**Interfaces:**

- Consumes: Tasks 3 to 5.
- Produces:
  - A user-scoped setting `gmViewLayout` (`scope: 'user'`, `config: false`, `default: 'focus'`, values `'focus'` and
    `'full'`), with `gmViewLayout(): 'focus' | 'full'` and `setGmViewLayout(layout): Promise<void>` in `settings.ts`;
    fix that table's "World settings" comment.
  - `GmViewInput` gains `focused?: FocusKey` and `collapsedToggles: ReadonlySet<string>`.
  - `GmView` gains `focused?: FocusKey`, `collapsedToggles: Set<string>`, `resolvedFromFocus?: FocusKey`, new `PARTS`
    `layout`, `command`, `list`, `focus`, and `_configureRenderParts(options)` (v14
    `client/applications/api/handlebars-application.mjs:88`) that keeps `tabs`, `layout`, `preparation`, `estimate` and
    either `command`, `list`, `focus` or `strip`, `left`, `right`. The root element carries `is-focus-layout` or
    `is-full-layout`.
  - Actions `focusItem` (`data-key`; sets `focused`, renders `['list', 'focus']`), `toggleGroup` (`data-group`; renders
    `['list']`), `setLayout` (`data-layout`; saves the setting, then a full render).
  - `PART_CONTEXTS.layout`, `.list` (words each `FocusRow`), `.focus` (the resolved key's item through the shared
    builders, `lost` when `resolveFocus` says so).

- [ ] **Step 1: Write the failing tests** in `tests/ui/gm-view/focus-render.test.ts` with `render.ts`: the `list` part
      marks the focused row with `aria-current="true"` and gives every row `data-action="focusItem"`; the `focus` part
      for an obstacle key draws the obstacle partial's result buttons; for a waiting complication, the attention entry's
      controls; for `improvised`, Task 3's partial; for `log`, the reminders above the log; for an objective key, its
      progress, off-card counter, Mark complete and hidden toggle without its obstacles; for a lost key, the lost
      notice; every other `FocusKind` renders its spec 5.5 controls without a missing partial; the `layout` part has
      both buttons with the current one `aria-pressed="true"`.
- [ ] **Step 2: Run them to see them fail.** Run: `npx vitest run tests/ui/gm-view/focus-render.test.ts`. Expected:
      FAIL.
- [ ] **Step 3: Implement** the parts, templates, actions and setting. On each render the view resolves its focus with
      `resolveFocus`; when `resolvedFromFocus` is set and that item no longer waits, it uses `focusAfterResolve` and
      clears the field. Actions that resolve a needs item set `resolvedFromFocus` when the item was the focused one. The
      list is one tab stop: in `_onRender`, a `keydown` listener on the list's `nav` (never on the document) moves DOM
      focus with Up, Down, Home and End over the rows; rows are buttons, so Enter and Space work natively. Focus layout
      CSS: the command part spans the window and never scrolls, the list (about 280px) and the pane scroll on their own,
      and the command row wraps at 1000px.
- [ ] **Step 4: Run the tests.** Run: `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(gm-view): add the focus layout`.

### Task 7: Documents and live verification

**Files:**

- Modify: `docs/design/2026-12-09-infiltration-module-design.md` (sections 7, 8 and 10, as the spec's section 6 says),
  `docs/design/2026-12-10-gm-view-focus-mode-design.md` (status line: implemented)

- [ ] **Step 1: Update the module design** as spec section 6 says. Leave section 13 alone: this PR adds no API calls.
- [ ] **Step 2: Run the verification gate.** Run each and read its exit code and last lines: `npm run typecheck`,
      `npm run lint`, `npm run format:check`, `npm test`, `npm run build`, `git diff --check`. Expected: all exit 0.
- [ ] **Step 3: Check it live** as `AGENTS.local.md` says (headless dev world only, real viewport): in both themes and
      at 1000 by 640, every row of spec table 5.5 reachable and working; the bars never scroll away; triggering a
      complication changes the list, not the focus; resolving it from its focus moves to the next needs item; a result
      for a PC marks the chip; an improvised check created from the party bar, resolved, edited and removed, in both
      layouts; Full view otherwise as before; the layout choice survives a reload. Read the console filtered to
      `pf2e-infiltrator`. Screenshot each layout and theme.
- [ ] **Step 4: Clean up the live check:** `stop`, then `link` from the main checkout, and report where the link points.
- [ ] **Step 5: Commit** `docs: describe the gm view focus layout and improvised checks`.
