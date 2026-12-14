# The design file format

A design is everything the GM prepares for one infiltration: the objectives and obstacles, the Awareness track,
complications, opportunities, timers, Edge Points and preparation. PF2e Infiltrator reads it from a design journal, and
a design file is that journal exported as JSON.

This document is for whoever writes design files, by hand or with an AI assistant. It explains how a design fits
together and what the design checker warns about. For the exact fields, read the JSON Schema in
[`schemas/design.schema.json`](../schemas/design.schema.json), and for a complete design that uses nearly every feature,
read [`examples/example-infiltration.json`](../examples/example-infiltration.json). The rules behind the module are in
the design document,
[`docs/design/2026-12-09-infiltration-module-design.md`](design/2026-12-09-infiltration-module-design.md).

## A minimal design

This is a whole design file. It imports, the checker has nothing to say about it, and it plays: one objective with one
obstacle, and an Awareness track with two bands that fails at 10.

```json
{
  "name": "A Quiet Warehouse",
  "pages": [
    {
      "name": "Design",
      "type": "pf2e-infiltrator.design",
      "system": {
        "schemaVersion": 1,
        "round": "10 minutes",
        "awareness": {
          "bands": [
            {
              "id": "calm",
              "name": "Calm",
              "gmText": "The night watch dozes.",
              "playerText": "The warehouse is quiet.",
              "thresholds": [{ "id": "calm-0", "from": 0 }]
            },
            {
              "id": "alert",
              "name": "Alert",
              "gmText": "The watch is up and walking the aisles.",
              "playerText": "Lanterns move between the crates.",
              "thresholds": [{ "id": "alert-5", "from": 5, "dcIncrease": 1 }]
            }
          ],
          "failAt": 10,
          "failure": {
            "gmText": "The watch raises the alarm.",
            "playerText": "A whistle shrills. You have been seen."
          }
        },
        "objectives": [
          {
            "id": "get-the-crate",
            "name": "Get the crate",
            "gmText": "The crate is in the back corner.",
            "playerText": "The crate you came for is somewhere at the back.",
            "obstacles": ["the-aisles"]
          }
        ],
        "obstacles": [
          {
            "id": "the-aisles",
            "name": "The Aisles",
            "scope": "group",
            "ip": 3,
            "gmText": "Narrow aisles, and one old watchman.",
            "playerText": "Stacked crates, and the sound of someone snoring.",
            "options": [
              {
                "id": "sneak",
                "roll": { "kind": "skill", "skill": "stealth" },
                "approach": "Keep to the shadows between the crates."
              },
              {
                "id": "climb",
                "roll": { "kind": "skill", "skill": "athletics" },
                "dc": { "kind": "level", "adjustment": "hard" },
                "approach": "Go over the top of the stacks."
              }
            ]
          }
        ]
      }
    }
  ]
}
```

Everything left out takes its default: no start options, no flags, the core clock of 1 AP at the end of each round, no
complications, opportunities, timers, Edge Points or preparation. Each option's DC is the party's level-based DC unless
the option says otherwise.

## Importing a design

A design file is a normal Foundry journal export with one page of type `pf2e-infiltrator.design`, whose `system` is the
design. Import it with the **Import Infiltration** button in the Journal sidebar: paste the file or choose it, pick the
folder the new design journal goes into, and press Import. Foundry's own **Import Data** on a journal entry (right-click
it in the Journal sidebar) does the same onto an entry that already exists. A file that breaks the schema (a wrong type,
a missing required field) still imports, so that nothing is lost, but its design journal lists where it breaks the
schema, and no run can start from it until it is fixed. A file that fits the schema can still have problems the schema
cannot see, which the design checker reports (see below). Either import also drops, without a word, any top-level key of
the design that the schema does not have, so a misspelt key simply vanishes.

The design journal's name is the run journal's name too, with "(run)" after it, and players see the run journal: name
the design for the players' eyes.

The macro API can do the same from a script: `createDesignJournal(design)` takes a design or a whole exported journal,
checks it against the schema first and refuses it with the errors when it does not fit (an unknown top-level key
included), then imports it onto a new entry. The API only creates design journals: to import a changed file onto an
existing one, use Foundry's Import Data as above. The calls are documented in [`src/api/api.ts`](../src/api/api.ts).

The Journal sidebar also has a **Starter Infiltration** button. It makes a design journal from the starter design that
ships with the module: the six GM Core preparation activities, linked to the pf2e compendium, and one placeholder
objective to replace with your own.

## Re-importing during a run

A run is a separate journal that names its design journal and keeps its own log. To change a design while a run is under
way, import the changed file onto the same design journal. Foundry's import keeps the design journal's id, folder,
ownership and place in the sidebar, and replaces everything else: every page, the journal's name and its flags. The run
then replays its log against the new design:

- Everything the GM did stays in the run's log.
- An event that names an id the new design no longer has is kept but does nothing. The GM view lists it under "Needs
  attention" so the GM can undo it or put the id back.
- Any event the new design leaves with nothing to do (an orphan, or one the replay now declines) loses what it granted,
  and whatever it acted on is as if it never happened: a complication it dismissed or resolved waits again, a timer it
  applied waits again.
- An Edge Point the party holds stays as it was granted when the new design changes or removes the library entry or the
  effect it came from, because the event that granted it recorded it. Two exceptions: an Edge Point granted as soon as
  the run opened was recorded by no event and follows the new design (the checker warns about it, `grantAtOpening`), and
  one whose grant effect the new design keeps but no longer fires is no longer held.
- Edge Points the GM saved to the library from the GM view during play live on the design page, so a re-import erases
  them. Add them to the source file to keep them.
- Card pages are renamed to the new names of what they show.

So keep ids stable across versions of a design. Rename things by their `name`, never by their `id`.

## Ids

Every element has an `id` chosen by the author: bands and thresholds, objectives, obstacles, complications,
opportunities, timers, flags, start options, Awareness reasons, Edge Point library entries, preparation activities and
extra days. An id is letters, digits, hyphens and underscores, starting with a letter or digit; lowercase words joined
by hyphens, like `wharf-door`, read best. Ids share one namespace: no two elements of a design may have the same id,
whatever their kind. Check options have ids too, unique within their element.

Elements point at each other by id: an objective lists its obstacles, a condition names a flag or an obstacle, an effect
names the band to jump to or the library entry to grant. The checker reports an id that points at nothing.

## How a design fits together

**Objectives and obstacles.** An objective lists the obstacles that make it up, and says what completes it: every
obstacle (the core rule), an IP target across its obstacles, any N of them, or each PC through any one of its individual
obstacles. An obstacle is `group` (the party pools its IP) or `individual` (each PC earns their own), and offers two to
five check options. Each option is one way through: what is rolled, the DC, and an `approach` line players read on the
card.

**Awareness.** The track is a list of bands, the alert levels players are told about by name and `playerText`. Each band
has one or more thresholds, the AP totals where DC increases and first-time triggers sit. The first band's first
threshold starts at 0, thresholds rise in order, and `failAt` sits above the last one. Hidden AP counts toward the total
like visible AP, so it moves the band players see without them learning why.

**Complications, opportunities and timers.** A complication waits for the GM once a trigger fires (a threshold reached,
a critical failure on an obstacle, a round) and says who rolls: one PC, every PC, or the whole party scored together. An
opportunity is a chance the GM offers, once, repeatedly, until it succeeds, or once per fight. A timer counts down
rounds once started and offers its effects to the GM when it fires.

**Effects and conditions.** Results, options and timers change the run through effects (AP to a pool, a jump, IP, an
Edge Point, a timer, a complication, a flag, and notes that are only shown). Locks, closings, overrides and triggers
read the run through conditions (a flag, an obstacle overcome, a band reached, and so on, combined with `all`, `any` and
`not`).

**Results by degree.** Obstacles, complications, opportunities and preparation activities write results by degree. A
critical success with no result of its own uses the success result, and a critical failure with none uses the failure
result, so write a critical result only when it differs. A success or a failure with no result has none, and an empty
result written for a critical degree makes that degree do nothing.

**Edge Points.** The library holds the Edge Points a design can grant. A `good` one works as the rules say. A `dud` does
nothing, a `cursed` one turns the check into a critical failure, and a `leaky` one works but costs hidden AP. All of
them look alike to players until the GM reveals one.

**Preparation.** Activities the party can attempt before the infiltration, each with check options and results. A result
can carry `fakeAs`, the degree players are shown instead, so a secret activity can fail without anyone knowing.
Awareness Points a preparation result adds always go to the hidden pool, whatever pool the effect names, so that players
cannot read the cost of their preparation from a number; write `"pool": "hidden"` on those effects so the file says what
happens. A design with activities opens its runs in the preparation phase.

## Patterns that need no extra fields

- **A gate with its own check**, such as searching for a hidden door where a failure costs no AP: an opportunity that
  repeats until it succeeds, whose success sets the flag the obstacle's `requirements` wait for.
- **A result that depends on the situation** ("if the doors are barred, use the Failure result instead"): leave it in
  the GM text. The GM presses the other result button.
- **A prop that finishes an obstacle outright and raises the alarm**: the obstacle's `autoComplete` on a flag, with a
  jump effect that names the band.

## The design checker

The checker reads a design that imported and reports what will not play as written. The design journal shows its
warnings, the GM view shows them for the run's design, and the macro API returns them:

```js
const check = await game.modules.get('pf2e-infiltrator').api.checkDesign(designJournalId);
if (check.ok) check.warnings.forEach((warning) => console.log(warning.message));
else check.errors.forEach((error) => console.log(error.message));
```

`checkDesign` also takes a design object or a whole exported journal, before it is imported, and then reports schema
errors as well. Each warning has a `code`, the `elementId` to look at, and its data.

| Code                          | What it means                                                                                                                            | What to do                                                                                            |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `thresholdsStartAboveZero`    | The first band's first threshold starts above 0, so a run begins in no band.                                                             | Start the first threshold at 0.                                                                       |
| `thresholdOutOfOrder`         | A threshold starts at or below the one before it.                                                                                        | List thresholds in rising order, across bands too.                                                    |
| `bandWithoutThreshold`        | A band has no threshold, so the total can never be in it.                                                                                | Give every band at least one threshold.                                                               |
| `dcIncreaseDrops`             | A later threshold has a smaller DC increase than an earlier one.                                                                         | Make DC increases rise or stay the same. Each is the total increase from that point, not an addition. |
| `failAtNotAboveLastThreshold` | `failAt` is at or below the last threshold, which can then never be reached.                                                             | Raise `failAt` above the last threshold.                                                              |
| `duplicateId`                 | Two elements share an id.                                                                                                                | Give each element its own id; ids are unique across all kinds.                                        |
| `duplicateOptionId`           | Two options of one element share an id.                                                                                                  | Give each option its own id within its element.                                                       |
| `unknownReference`            | An id points at nothing of the kind expected.                                                                                            | Fix the id, or add the element it should name.                                                        |
| `unknownOption`               | An option id is not an option of the element named.                                                                                      | Fix the option id.                                                                                    |
| `obstacleOptionCount`         | An obstacle offers fewer than 2 or more than 5 options.                                                                                  | Give it two to five ways through.                                                                     |
| `automaticResultWithCheck`    | A complication or opportunity has check options and an automatic result, which never applies.                                            | Remove one or the other.                                                                              |
| `noCheckOrAutomaticResult`    | A complication or opportunity has neither, so nothing resolves it.                                                                       | Add check options or an automatic result.                                                             |
| `ipTargetUnreachable`         | An IP target needs more than its obstacles can give the smallest party.                                                                  | Lower the target, raise the obstacles' IP, or add obstacles.                                          |
| `dependsOnNamedOption`        | Something waits for a success on a particular option, which is known only when the result names the option.                              | Prefer a success on the obstacle, or make sure the GM names the option when applying the result.      |
| `requiredObstacleCanClose`    | An IP target requires an obstacle that can close, after which the objective can only be completed by hand.                               | Drop the closing, or the requirement.                                                                 |
| `untilSuccessWithoutCheck`    | An opportunity repeats until it succeeds but has no check, so it never succeeds.                                                         | Give it a check, or a different availability.                                                         |
| `fakeAsWithoutResult`         | A result is shown as another degree that has no result, so players are shown no text.                                                    | Write the result for the degree it is shown as.                                                       |
| `grantAtOpening`              | An effect grants an Edge Point as soon as the run opens, which is not stored with the run and changes when the design is imported again. | Grant it from an event instead, such as a preparation result or an obstacle's result, or by hand.     |

A design can be imported and played with warnings: the module never blocks the GM. The warnings say where the design
will surprise you.
