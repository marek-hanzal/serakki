# Core Model

## World time

Hint: time day night dawn dusk noon midnight start clock

`start.time` nastavuje nový svět v herních minutách (720 = 12:00, 0 = půlnoc); save obnovuje přesný Runtime `time`. Tick posouvá společný čas všech Spaces: cyklus trvá 64 minut simulace, pauza jej zastaví a Speed up zrychlí. Den je 06:00–18:00; dawn/noon/dusk/midnight trvají 90 herních minut od 06:00/12:00/18:00/00:00. Dawn patří do dne, dusk do noci. Engine poskytuje časová i světelná fakta; autorské podmínky času a osvětlení zůstávají samostatná integrace.

## Items

Hint: Item Definition, Runtime Instance, Item UI

An Item definition sets behavior and presentation; each placed copy is an independent instance. Its Units, Lifetime, Interval, Inventories, and production state are not shared with other copies.

Item `ui` changes presentation only. Use `default` when players should see all visible manual Lines, and check whether titles reveal spoilers or jokes. Use `simple` for the same standard Detail restricted to the visible effective Default manual Line, with its usual inputs, queue and active-job controls. It omits the Default selection toggle. A missing or hidden Default shows item information only, without substituting another Line.

Use `ui: "direct"` for a visible Item whose plain Board click should enqueue its effective Default manual Line without opening Item Detail, such as a free portal or backpack. No Default or blocked admission means no action and no Detail fallback. Rules, inputs, queue capacity, Inventory and Space outcomes keep their ordinary engine semantics. Direct changes only Board click policy; Board hover uses an open hand for grabbable Items and a pointing hand for a currently available Direct action; unavailable Direct actions retain the open hand. Holding Shift previews an admitted effective Default action with the pointing hand; Ctrl (also Ctrl+Shift) previews filling its queue with the Queue cursor. Modifier changes update a stationary pointer and change no command admission. An Item with a running job ordinarily shows the turning Wait hourglass; an available explicit Shift/Ctrl shortcut previews Action/Queue before that hover cue; its ordinary click and drag behavior remains available according to engine admission. During dragging, cursor feedback uses the engine drop preview for Merge, Swap and Reject while dragging; Move and same-location drops retain the right-hand pinch. Pending drop confirmation shows Wait only over the canvas while accepted generations remain unsettled. The dismissible background around Detail and the Board cheat picker uses a return arrow only on that exact background, never inside the panel. Admitted right-button Pan takes priority, and directional edge-navigation arrows have lower priority than a held Item. References from recipes, inputs or outputs open the same standard single-line Detail as Simple, and Studio/MCP can still inspect and edit the Item. Author it through `create_item`, `edit_item` or `edit_items`; their canonical schemas expose the same `ui` enum.

Item `progress: "hidden" | "default"` controls only the progress indicator on the Board. Every stored Item requires this field; new Items start at `"default"`. `"hidden"` suppresses Board progress, independently of `ui`. Item Detail progress and timers remain visible under their ordinary rules. Studio, `create_item`, `edit_item` and `edit_items` author the same root field.

## Item Lighting

Item `lighting` is independent of Artwork. Omission means a passive shadow caster. To emit light, set `lighting: { shadow: true, shadowOffset: { x: 0, y: 0 }, occlusionColor: "#241B30", source: { color: "#FFF0C8", intensity: 0.7, saturation: 1, radius: 5, itemTint: { color: "#FFF0C8", strength: 1.6 } } }`. Set `shadow: false` to stop this Item casting shadows; it can still receive and emit light. `shadowOffset` and `occlusionColor` are required when lighting is authored. The latter sets a multiplicative color for the soft contact outline under the picture, independent of directional casting; white turns this outline off. Its dense core, soft edge and upward fade darken the already-lit ground without ever brightening it, so it disappears on black ground. The offset shifts all upright image shadows in percent of one full tile: `{ x: 0, y: 0 }` follows the original picture; positive X moves right, positive Y down. Negative values move left/up. It does not move the Item image, and all light directions are calculated from the Item center plus this offset. The full image shadow moves away from each source by at most 0.20 cells. Directly overhead it remains aligned and slightly larger, without rotating. Each whole silhouette stays full-strength for sources within one cell, transitioning smoothly to fainter between one and five cells. Each shared image mask has its penumbra baked once; sources reuse it without per-source blur passes. For each source, shadows max-merge without blocking that source twice. The mask affects only its light; other lights and ambient can fill its shadows. Source strength, radius and falloff set the visible contribution. There is no directional gradient. Required `itemTint` colors and boosts nearby other Item artwork with distance falloff. It has a hex `color` and `strength` 0–4; values above 1 boost artwork without adding physical shadow fill. Material `emissive` owns the emitter’s visible surface brightness independently of its light source. Atmosphere `shadowCapacity` only fades local shadows as competing ambient and other lights fill them; optional Sun/Moon bodies remove atmospheric ground light only, so local lamps fill them without being darkened twice. In Cycle they move along an arc and crossfade at dawn/dusk. Source intensity is intrinsic (0–64) and does not change between environments. Studio presets use power 5 for Fire, 2.4 for Campfire, 0.18 for Candle and 4 for Torch. Increase source power for stronger illumination; artwork response is not physical emission. Display energy is bounded before multiplying artwork, preserving its shading. Required source `saturation` (0–2) blends with atmospheric saturation by incident linear luminance: 0 desaturates nearby surfaces, 1 restores original color richness, and 2 makes them more vivid. The effect fades with the light, without changing physical RGB, energy or shadow fill. Source colors decode into linear light before accumulation, preserving their warmth through display encoding. Radius is a positive circular distance in Board cells where contribution fades to zero, with softened inverse-square falloff and a smooth finite boundary inside. Material `emissive` and its `bloom` control visible surface emission and halo independently; neither contributes a logical light source. `edit_item` replaces the whole lighting field; patch `lighting: null` clears it back to a passive caster.

## Item Artwork

Hint: Artwork, Material, Item State, Scale

An Item's `artwork.materialUid` selects exactly one Material. That Material owns its base Artwork and optional surface, emission and Glow maps. `artwork.scale` (0.25–1) scales the image canvas inside the tile without changing Board occupancy.

Each Item definition selects a fixed Material. A Merge replacement or lifecycle outcome producing a different Item can change what the player sees. Units, Lifetime and production progress do not automatically select another Material. Create standalone Artwork for each distinct visual state and inspect its Material preview before assigning it.

## Spaces

Hint: Space, Board

Each Space definition owns dimensions and a disabled-cell `mask`; empty mask enables the full rectangle. Every instance shares that geometry while retaining independent contents. Disabled cells cannot hold Items or delivery-origin reservations and cannot be movement, transport or production destinations. They are receiving-surface holes, not walls or pathfinding obstacles along the current hop animation. Each Space instance is an isolated Board with its own contents. All Spaces continue simulating, including those the player is not currently viewing.

## Inventories

Hint: Item Instance, Space

An Inventory is a Space owned by one Item instance: two boxes never share contents. Each instance creates at most one room per Space UID, initialized on first use and preserved on later visits. Destroying the owner recursively destroys its Inventories and their contents. Nested or self-referential Inventories are allowed.

## Board Spaces

Hint: Start Space, Space Outcome, Inventory, Board Capacity

A Space definition owns its UID, title, dimensions, starting Items and required Atmosphere. It has no global/Inventory mode. `start.currentSpaceUid` selects the initial global instance and must occur in `start.initialSpaceUids`, the explicit list initialized at game start. Other global instances initialize on first successful use; Inventories initialize lazily per exact owning Item and Space UID. Every existing instance simulates, whether global or Inventory and whether visible or unseen. Re-entry preserves state; only explicit Reset Space rebuilds an instance. Invalid definitions or stale instances reject domain admission; there is no undefined-room fallback.

A Reset Space outcome can replace an instance's Board while the player is elsewhere. Replacement destroys that instance's Items and work, then creates fresh Items without navigating. Board area is a gameplay resource: leave cells for outputs, deliveries, returned inputs, and movement. A full Board can block an otherwise valid interaction; rebuilding from another Space definition can tighten or expand those possibilities.

# Operations

## Lines

Hint: Line Trigger, Default Line, Job Queue

An Item owns standalone Lines with availability Conditions, inputs, weight, Outcomes and presentation. Optional Production rows reference these definitions and own duration, Default, visibility, UI and Influences. Interval, Lifetime and existing Units depletion instead reference candidate Line UIDs. They select one eligible definition by weight and execute immediately once inputs are ready, with no additional work duration. Several independent uses can share one definition.

For visible Lines on a `default` UI Item, actively choose fitting Artwork for `line.artwork` instead of leaving this optional field empty by default. It gives the Line a visual backdrop in Item Detail and makes its production row look substantially better in the game.

Production `ui` is independent of Item `ui`. Default shows inputs; Simple hides that panel while retaining all requirements and normal work controls. The definition supplies its title, description, Artwork, inputs and Outcomes.

Mark a Production row Default when it is the intended engine selection and direct Board action. At most one row is authored Default; a standalone Line has no Default flag.

Production requests can wait for missing materials and Autofill. Its `maxQueueSize` counts active and pending work across the owner. Timer-only consumers retain capacity one. Timer selection and admission retain their normal readiness policy; once material arrives, an atomic instant attempt settles without a timed Job. Blocked output keeps the attempt pending without partial input/Unit spending. On termination, loose-kill finishes accepted work while kill-switch cancels it. Other removal does not invoke ending Lines.

Use `consume` for ingredients: completion or abort destroys them without triggering terminal Lines. Use `reserve` for tools: the same instance returns near the producer, so leave a free cell or completion waits.

## Merges

Hint: Space Merge, Source Action, Target Effect

An explicit Merge belongs to the dragged source: `use` keeps it without spending Units, `consume` destroys it, and `spend` removes one Unit. The target effect independently keeps, removes, replaces, stacks, restores, or spends one Unit from the receiver. A surviving source is placed near the target; `use` preserves its identity, timers, remaining Units, Default selection, stored inputs, and outbound deliveries. Active or queued production blocks `use`. Merge direction is not inferred in reverse.

Use that direction deliberately for puzzles or humor: dragging a Key onto a Door can unlock it, while dragging the Door onto the Key does nothing unless the Door owns a separate matching Merge.

A receiver-owned Space Merge transports any dragged Item to a Space or its Inventory, unless the source has a matching explicit Merge. Transport does not move the player; `space: "previous"` rejects the drop when no previous Space exists.

## Stack and Restore

Hint: Stack Restore Sleeping Item Temporary Transformation In Stack

Use `{ type: "stack", itemUid, enable: alwaysConditionUid, disable: neverConditionUid }` as an Outcome, or Merge target `{ effect: "stack", result: itemUid }`, to preserve the exact owner/receiver asleep and create one fresh active form with its own defaults. Restore is `{ type: "restore", enable: alwaysConditionUid, disable: neverConditionUid }` or target `{ effect: "restore" }`. It retires the active form, aborts its own work normally, and returns its immediate preserved predecessor at the active form's current location. With no predecessor, Restore removes the form. Nested transformations are LIFO; at most 64 forms include the active top. Merge source costs and all results settle atomically. Lines use the ordinary queue; an external target Stack can pause a busy producer.

The sleeping root's own Lifetime, Interval, queued starts and Job progress/completion freeze, including a Job already ready for output. Held material keeps normal spoilage and can abort that preserved Job; accepted deliveries still reach the original input, but sleep admits no new demand. Restore never refunds consumed material, recreates spoiled material or resets preserved Units/timers. A restored exhausted form follows normal termination immediately. Each form owns separate Inventory rooms; sleeping owners' rooms remain alive with normal simulation. Permanent removal, consumption or Replace destroys the attached sleeping chain; use another Stack for a reversible transformation.

Normal exists/count/range queries hide sleeping forms and their held production contents, even across Spaces. Live Board contents of their Inventory rooms remain queryable. An in-stack Rule has no query: it observes exact sleeping ancestry, including held material and its live Inventory rooms; an active top with predecessors is not itself sleeping. Use the Rule in a named Condition bound to Line Enable or Disable, for example an interior workshop disabled while its house sleeps. Lifetime has no separate inline rules. No Condition bypasses mandatory sleeping-root pause.

Every Outcome retains its captured exact owner. Stack → Move does not move the new form; Restore → Move does not move the restored predecessor. Restore adds no generic death-output trigger, and aborted work has no successful output.

## Outcomes

Hint: Item Outcome, Move Outcome, Space Outcome, Reset Space Outcome, Roll Order

Line and Merge Outcomes create Items, stack or restore their exact owner, move their existing owner, navigate the player to a named global Space, Previous Space, or Inventory, or explicitly rebuild an instance with a Reset Space outcome. Line outputs and spatial rules use the owner's physical origin. Merge outputs and spatial rules use the receiving target's captured Board location, including after its removal or replacement: a saw dragged onto a tree emits wood around the tree, not around the saw's previous cell. Merge outcome ownership stays with the dragged source (or receiver for Space transport), so Move and Inventory still act on that owner. Item outputs without `spaceUid` remain in the origin Space even after navigation; an explicit Item `spaceUid` drops on that Board around a present return portal (exact origin Space first, then `previous`, then Board center) without navigating, retaining origin-based rules and ordinary pending/discard policies. Optional `position: { x, y }` requires explicit `spaceUid` and `placement: "drop"`, overrides that portal/center origin and first uses ordinary nearest-empty placement for the complete quantity. Each newly placed identity then checks the originally addressed cell in order for a standard directional Merge (source rule first, then receiver Space transport). No matching rule leaves placement unchanged; matching-rule rejection rolls back the owning settlement. This check never swaps or searches neighboring occupants. A Reset Space outcome (`type: "space-reset", spaceUid`) rebuilds the exact captured origin instance; optional `targetSpaceUid` instead targets that definition's global instance. Rebuild preserves instance identity and changes its active definition.

Move chooses a random eligible cell at its authored Chebyshev distance within the same Board. An empty cell relocates the same Item instance without resetting its state. An occupied cell is eligible when the moving Item owns a matching explicit Merge or the receiver owns a Space Merge; the source-owned match takes precedence. Landing there runs that Merge with the mover as source, so receiver-owned transport can carry the existing instance to another Space or Inventory. Without an eligible cell, Move does nothing.

One available weighted set is chosen; if none qualifies, nothing is emitted. Its guaranteed and chance rolls resolve in authored order. One chance check gates its entire roll, and outcome Rules may discard results without rerolling. Order matters: a Space reset erases earlier Item outputs in its Space, while later outputs use the new Board. The last successful Space outcome wins. `space: "previous"` refers only to the last committed navigation; without one, it does nothing.

## Rules

Hint: Item Query, Enable/Disable, Line Selection

Rules test Item queries with `exists`, exact `count`, or inclusive `range`. A count range requires at least one of optional `min` and `max`; an omitted bound is unbounded (`min: 2` means ≥2, `max: 10` means ≤10). Both bounds must be nonnegative integers, with `max >= min` when both are present. Input and outcome quantities still require both positive bounds. Board query distances use Chebyshev steps (diagonals count) within the owner's Space: `any` includes the whole Space and its own cell, `self` is its cell, `close` one step, `near-close` one or two, `near` exactly two, and `far` any positive distance excluding Self. Rule-only `ConditionQuerySchema` additionally accepts `distance: "spaces"`, displayed as Spaces: all matching live identities across every Space, including item-owned Inventories and the querying item. Material and Units inputs use Board-only `QuerySchema` and reject `spaces`; Move distances remain Board-local.

Conditions count each matching live identity once at its physical origin, including Input, Job-consumed and reserved material through its owner (also nested ownership); deliveries and departed terminal owners retain their canonical Board origin. Moving material into a building does not make it cease to exist. Use `spaces` to check possession across normal movement/storage. Stack is an explicit exception: sleeping forms and their held production contents are absent, while live Inventory-room contents remain present. Use `any` when local presence must survive Autofill into the querying building; `far` excludes that building’s cell. Material Autofill and unit payers still select only direct Board items; Autofill always excludes its own runtime identity and never takes another producer’s held material.

Lines require four named Condition UIDs: `enable`, `disable`, `show` and `hide`. A Line can run only when its Enable Condition passes and its Disable Condition does not. It is visible only when its Show Condition passes and its Hide Condition does not. Disable and Hide are vetoes. There are no boolean availability/visibility defaults or inline Line Rules. A selected gate Condition may affect both new work and work already running.

A named RuleSet combines anonymous Rules with **AND**. A named Condition combines its RuleSet references with **OR**. Primitive `not` reverses one Rule; reference `not` reverses the whole RuleSet. A Rule may be `constant`, `exists`, `count`, `range`, `in-stack`, `illumination` or `time`. Hints belong to individual Rules and explain the observed fact before NOT; negation preserves that explanation.

For an ordinary recipe, choose an authored true constant Condition for Enable and Show and an authored false constant Condition for Disable and Hide. Discover exact UIDs with `condition_collection` and inspect their definitions with `condition_read`; a name such as Always is not a runtime keyword. Saving a Condition used by a Line changes that shared requirement.

Optional Production `influences` assigns ordered unique named Influence UIDs. Active duration multipliers combine first, then signed adjustments apply to that use’s base duration. The result rounds up and clamps at zero; an unrepresentable result admits no new Job. Accepted work captures duration at start. Later Influence changes affect future starts; live Line availability still controls current progress.

To allow a Line when a bright **or** dim lamp exists, author two named RuleSets, one for each lamp, and one Condition that offers those RuleSets as alternatives. Bind the UIDs and queries to the current project:

```js
const lampRuleSets = [
  { uid: brightLampRuleSetUid, title: 'Bright lamp',
    rules: [{ type: 'exists', query: brightLampQuery, not: false }] },
  { uid: dimLampRuleSetUid, title: 'Dim lamp',
    rules: [{ type: 'exists', query: dimLampQuery, not: false }] }
];
const lampCondition = {
  uid: lampConditionUid, title: 'Enough lamplight',
  ruleSets: [
    { ruleSetUid: brightLampRuleSetUid, not: false },
    { ruleSetUid: dimLampRuleSetUid, not: false }
  ]
};
const lampAvailability = {
  enable: lampConditionUid, disable: neverConditionUid,
  show: alwaysConditionUid, hide: neverConditionUid
};
```

Persist the RuleSets and Condition in the project catalogues, retaining peer definitions. Then put the four availability/visibility references on the Line while preserving its inputs and outcomes.

Outcome sets and individual Outcomes require named `enable`/`disable` Condition references, with availability `enable && !disable`. Set gates run before weighted selection; leaf gates run after the roll succeeds. A rejected leaf is discarded without rerolling. All gates use the operation's pinned Runtime and captured origin. Lifetime alone retains its inline Rules: conditions inside `when` combine with AND, every Enable must pass, and an active Disable vetoes it. Its base `enable` applies only when it has no inline Enable rules.

Item definitions have no global instance cap. To limit a building's creation, gate its production Line with an `exists` or `count` query over the intended reach. Use `spaces` for presence across all Spaces and Inventories, or a Board distance for a local condition. The rule observes live identities; it does not reserve future outcomes.

## Units

Hint: Item Units, Units Input, Merge Spend, Item Termination

`units.amount` is finite supply per Item instance; outcome `quantity` creates separate instances. Lines author whole-Item delivery (`materials`: consume or reserve) and Unit payment (`units`: spend from owner `self` or queried Board `target`) as **separate inputs**, each with its own query and distance. Every Units input explicitly needs `units.cost` and `units.from`; there is no payment default. A self Units input uses the owner's UID and `distance: "self"` (bound on save); do not embed Unit cost in `materials`. A recipe can consume Wood and spend one owner Unit, while a Lumber camp can spend a nearby Tree Unit without consuming the Tree. Merge `spend` removes one Unit from source or target. Zero triggers termination; Serakki's Tree then produces a seed.

## Lifetime and Interval

Hint: Interval, Lifetime

`interval` is duration plus a unique ordered `lines` UID list; `lifetime` is likewise finite duration plus its own candidate list. Both clocks continue in ordinary held storage, independently of Line availability, and freeze only for their exact sleeping form. An Interval pulse outside Board earns no catch-up work. Each consumer chooses one eligible Line by definition weight and adds no work duration. Lifetime expiry and existing Units depletion use the common terminal policy.

## Background playlists

Hint: Playlist Outcome, Music

`PlaylistOutcomeSchema` authors `{ type: 'playlist', playlistUid, enable: alwaysConditionUid, disable: neverConditionUid }`. `playlistUid` selects an exact named entry from `music.playlists`; omit it to return to the global `music.playlist`. The outcome changes one global, save-backed playlist selection when it settles. Audio smoothly crossfades to a random song from the new pool and continues ordinary shuffled playback. It is not a temporary Item-detail request. Selecting the current pool does not restart it. Referenced playlists must exist and cannot be deleted until their outcome references are removed.

# Cookbook: concrete compound behavior

The JavaScript fragments below are authoring values, rather than tool calls. Bind symbolic UIDs from current project reads, then insert the values with a revision-guarded `edit_item` or UID-free Line mutation. For saved write examples, request `knowledge({ topic: 'authoring' })`. Read each named schema through `schema({ format: "json" })` before adapting a fragment.

## Weighted single movement or one/two sequential hops

Schemas: `OutcomeTableSchema`, `MoveOutcomeSchema`, `roll.GuaranteedSchema`, `roll.ChanceSchema`.

```js
const weightedMove = [[70, 'close'], [25, 'near'], [5, 'far']].map(([weight, distance]) => ({
  weight, enable: alwaysConditionUid, disable: neverConditionUid,
  roll: [{ type: 'guaranteed', outcome: [{ type: 'move', distance, enable: alwaysConditionUid, disable: neverConditionUid }] }]
}));
const oneOrTwoHops = [{
  weight: 1, enable: alwaysConditionUid, disable: neverConditionUid,
  roll: [
    { type: 'guaranteed', outcome: [{ type: 'move', distance: 'close', enable: alwaysConditionUid, disable: neverConditionUid }] },
    { type: 'chance', chance: 0.5, outcome: [{ type: 'move', distance: 'close', enable: alwaysConditionUid, disable: neverConditionUid }] }
  ]
}];
```

**Pitfall:** weighted sets choose one alternative; ordered rolls coexist in that set. Close is one Chebyshev step, near exactly two, near-close one or two, and far any positive distance. A Move can invoke Merge or receiver transport; a Move with no eligible cell is a successful no-op. These values replace only the definition’s Outcome table. Retain its inputs and enable/disable pair; duration, Default and visibility remain on Production.

## Wash a tool while replacing its receiver

Schemas: `MergeSchema` / `merge.ReplaceSchema`, `ItemOutcomeSchema`. Append the following branch to the **dirty brush's** current Merge array, preserving painting and other washing branches.

```js
const washBrush = {
  target: { type: 'item', itemUid: waterUid },
  action: 'consume', effect: 'replace', result: dirtyWaterUid,
  outcome: [{
    weight: 1, enable: alwaysConditionUid, disable: neverConditionUid,
    roll: [{ type: 'guaranteed', outcome: [{
      type: 'item', itemUid: cleanBrushUid,
      quantity: { min: 1, max: 1 }, placement: 'drop', enable: alwaysConditionUid, disable: neverConditionUid
    }] }]
  }]
};
```

**Pitfall:** the source action consumes the dragged brush; the target effect replaces Water with Dirty Water. `result` belongs only to a replace effect. The clean brush is a new output around the receiver's captured cell, and needs Board capacity. Reverse dragging requires a separately authored branch. A Dirty Bucket washing branch can use the same structure with its own exact target and replacement UIDs.

## A portable container with separate Item and player routes

Schemas: `MergeSchema`, `SpaceDestinationSchema`, `SpaceOutcomeSchema`, `CompleteItemLineSchema`.

```js
const destination = { type: 'inventory', spaceUid: bagSpaceUid };
const bagTransport = { action: 'space', space: destination, effect: 'keep' };
const enterBag = {
  uid: 'line:open-bag', title: 'Open bag',
  enable: alwaysConditionUid, disable: neverConditionUid,
  input: [],
  outcome: [{ weight: 1, enable: alwaysConditionUid, disable: neverConditionUid, roll: [{
    type: 'guaranteed', outcome: [{ type: 'space', space: destination, enable: alwaysConditionUid, disable: neverConditionUid }]
  }] }]
};
const windowTransport = { action: 'space', space: 'previous', effect: 'keep' };
const leaveBag = {
  uid: 'line:look-outside', title: 'Look outside',
  enable: alwaysConditionUid, disable: neverConditionUid,
  input: [],
  outcome: [{ weight: 1, enable: alwaysConditionUid, disable: neverConditionUid, roll: [{
    type: 'guaranteed', outcome: [{ type: 'space', space: 'previous', enable: alwaysConditionUid, disable: neverConditionUid }]
  }] }]
};
```

Put `bagTransport` in the bag Merge array and `enterBag` in its Lines; add a Production row with its own UID, `lineUid: enterBag.uid`, runtime zero, intended Default and Show/Hide Conditions. Do the same for `leaveBag` on the Inventory window Item. Keep only one Default per Item Production.

**Pitfall:** receiver-owned transport moves the incoming Item; a Space outcome moves the player. The room is lazy and keyed by exact owner instance plus Space UID. Later use preserves its contents and identities. Destroying the bag recursively destroys the room and its contents. Use the same Space UID for Inventory navigation and transport on one exact owner. All existing global and Inventory instances keep simulating while unseen. `previous` is the last committed navigation, not a return stack; a route through several rooms needs an intentional return design.

## Send a physical completion marker to another world Space

Schema: `ItemOutcomeSchema`.

```js
const notifyHome = {
  type: 'item', itemUid: noticeUid,
  quantity: { min: 1, max: 1 }, placement: 'drop', spaceUid: homeSpaceUid,
  position: { x: 2, y: 1 }, enable: alwaysConditionUid, disable: neverConditionUid
};
```

**Pitfall:** both zero-based coordinates must fit the initial target dimensions when saving (selected Space definition). The selected origin may be occupied. Ordinary placement and its full-quantity capacity check happen first; the new Items then attempt Merge against a different occupant at the authored address. Keep at least one free cell for one output even if its Merge consumes it. No matching rule retains ordinary placement; a matching Merge that cannot settle blocks the whole operation for retry. Placement-born merges and nested Move/terminal interactions share a finite work allowance; exhaustion leaves ordinary placement in place. A later runtime Space can shrink the Board; ordinary nearest-empty placement still applies, with unchanged pending/discard capacity rules. Omit `position` to drop around a present destination return portal (exact physical origin Space first, then `previous`, then Board center) without player navigation or a Space reset; capacity still matters. Omitting `spaceUid` uses the captured physical origin, even when a preceding outcome navigates the player. Discover the actual home Space UID from project reads. To emit once, give the producer one Unit and a Line input spending one self Unit, rather than relying on room revisits to reset state. The marker must have a consumer in its destination Space.

## An interval actor retires when that marker arrives

Schemas: `CompleteItemLineSchema`, `InputSchema`, `RuleSetSchema`, `ConditionSchema`, `QuerySchema`. Give actor and marker `units: { amount: 1 }`; configure the actor's `interval.intervalMs` (at least 100 ms) and `interval.lines` candidate list. Preserve its other fields. Here `actorUid` is that actor definition, and the marker must be on its Board at a positive distance.

```js
const noticeQuery = { selector: { type: 'item', itemUid: noticeUid }, distance: 'far' };
const retire = {
  uid: 'line:task-finished', title: 'Task finished',
  enable: noticePresentConditionUid, disable: neverConditionUid,
  input: [
    { type: 'units', units: { cost: 1, from: 'target' }, query: noticeQuery },
    { type: 'units', units: { cost: 1, from: 'self' },
      query: { selector: { type: 'item', itemUid: actorUid }, distance: 'self' } }
  ]
};
```

First author `noticePresentConditionUid` with an exists Rule over noticeQuery. Add retire to the actor’s definitions and its UID to `interval.lines`. For competing movement Lines use that Condition as Disable, preserving existing veto alternatives. The instant attempt spends marker and owner Units atomically; omit Outcome when nothing is produced.

**Pitfall:** a pulse chooses one eligible Line, not a fallback sequence. Gate required facts before selection. Timers add no work duration; Production supplies duration separately. Query counts observe identities rather than remaining Units. A depleted loose-kill owner can remain while accepted work settles, so inspect Runtime before claiming disappearance. Omit an absent Outcome table instead of saving an empty array.
