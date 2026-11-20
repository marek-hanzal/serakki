# Outcomes and compound recipes

## Outcomes

Hint: Item Outcome, Move Outcome, Space Outcome, Reset Space Outcome, Roll Order

Creation chooses the operation directly. Every operation schema (`MoveOutcomeSchema`, `ItemOutcomeSchema`, etc.) has an optional `available` local Condition UID. Its **Available** field may be assigned or cleared while editing. Omission runs the operation without a Condition check; a selected Condition must pass.

Item actions operate on exact Self. In an Apply/Receive branch, Self is that branch’s actual participant. Item Drop (`type: "item", subject: "item", itemUid, quantity, placement`) creates new identities; Self Drop (`type: "item", subject: "self", placement`) relocates exactly one existing identity with all state and no quantity. `placement` is drop or random; random chooses an enabled origin, including occupied cells, then nearest empty placement. Both use optional `destination`: omitted for placement anchor, `{ type: "space", spaceUid }`, `"previous"`, `{ type: "parent" }`, or `{ type: "inventory", spaceUid, owner: "self" | "interaction-target" }`. `interaction-target` requires Apply/Receive; Self cannot enter its own Inventory. Missing destination/history or capacity rejects the attempt. Production and Intervals support Self Drop too.

Use `destination: { type: "parent" }` on Item Drop or Drop Self to exit the physical origin Inventory one level beside its exact owner at its current position. This follows a moved or nested bag, independently of the displayed Board and player Previous Space. A non-Inventory origin, missing owner or full parent blocks the atomic attempt; ready Jobs retry normally. Self retains its exact identity and Counters.

Conditions retain the branch's own origin; Apply/Receive placement uses captured Target, while ordinary consumers use their own origin. Positioned Item Drop requires a global Space in its position target and `placement: "drop"`; the coordinates anchor ordinary nearest-empty placement of the complete quantity. Spawning never invokes Apply/Receive or Swap. Replace (`type: "replace", itemUid`) removes exact Board Self through ordinary cancellation and ownership cleanup, then creates a fresh independent identity at its released cell. The replacement starts with its own defaults. An explicit Transfer Counter after Replace in the same plan copies one Counter’s value and effective bounds. Schedules, sequences and Inventory rooms do not transfer. Exact placement and later Outcomes commit together with cleanup. A later block rolls the complete attempt back. Later Self operations, including Self Order and Self-owned Inventory operations, keep the retired original ID and do nothing; Query and captured targets never follow the successor. Drop and other Outcomes continue from their captured origin.

Move (`{ type: "move", target?, available? }`) advances actual Self. A missing target wanders among legal neighbors, while an Item/Group/Any target approaches the nearest reachable matching Board instance in the exact Space. Each invocation makes at most one neighboring step/contact; diagonal side cells must both be free. Occupancy, holes and masks apply. A contact uses one ordinary Apply/Receive with source-owned priority, without alternate retries. No legal route or rejected contact blocks the complete attempt. A held Self blocks before randomness. Retired exact Self is a no-op. Movement Conditions belong to the calling plan, Outcome set and Move Outcome. Each Move uses its own authored Destination/Target. No concrete runtime target or route is saved. See [movement](../../studio/movement.md).

A direct sequence (`type: "sequence", outcome[]`) applies its outcomes in order. Weighted sets (`type: "roll-set"`) can gate each alternative with an optional Available Condition. One eligible weighted set is chosen. If none qualifies, nothing is emitted. Direct timer and interaction plans can also carry an Available Condition. Each set explicitly chooses `type: "sequence"` with `outcome[]` or `type: "roll"` with `roll[]`. Rolls resolve in authored order, each with one shared `chance` from 0 to 1; 1 always passes without a random draw. One chance check gates its entire roll, and Outcome Conditions may discard results without rerolling. Order matters: a Space reset erases earlier Item outputs in its Space, while later outputs use the new Board. The last successful Space outcome wins. `space: "previous"` refers only to the last committed navigation; without one, it does nothing.

## Explicit removal

Hint: Remove Outcome, Exact Owner, Interval

`RemoveOutcomeSchema` is `{ type: 'remove' }`. It removes the operation's captured exact owner, with no selector, target Item UID or quantity. An action on a Campfire can explicitly remove that Campfire; it cannot use this Outcome to select some other nearby Item.

An Interval pulse does not imply removal. If an Item should disappear at that point, author Remove in its action. Without it, the owner and its periodic intervals remain active. An earlier transformation never retargets a later Remove to a newly created replacement.

## Background playlists

Hint: Playlist Outcome, Music

`PlaylistOutcomeSchema` authors `{ type: 'playlist', playlistUid }`. The required `playlistUid` selects an exact entry from `music.playlists`; an empty playlist selects silence. Optional `music.defaultPlaylistUid` applies only to new games and initial package playback. Without it, the game starts silently and can still select a playlist later. The outcome changes one global, save-backed playlist selection when it settles. Audio smoothly crossfades to a random song from the new pool and continues ordinary shuffled playback. Selecting the current pool does not restart it. Referenced playlists must exist and cannot be deleted until their default and Outcome references are removed.

## Compound recipes

These JavaScript fragments are authored values. Bind symbolic UIDs from current project reads, inspect each named schema, and apply them through Item tools using the current authoring token. Read `knowledge({ topic: "authoring-items" })` for saved write recipes. Preserve peer definitions and bindings.

## Weighted movement targets or one/two sequential hops

Schemas: `OutcomePlanSchema`, `MoveOutcomeSchema`, `OutcomeRollSchema`.

```js
const weightedMove = {
  type: 'roll-set',
  sets: [[70, undefined], [25, { type: 'item', itemUid: sheepItemUid }], [5, { type: 'item', itemUid: mineItemUid }]].map(([weight, target]) => ({
    type: 'sequence', weight,
    outcome: [{ type: 'move', target }]
  }))
};
const oneOrTwoHops = {
  type: 'roll',
  roll: [
    { chance: 1, outcome: [{ type: 'move' }] },
    { chance: 0.5, outcome: [{ type: 'move' }] }
  ]
};
```

**Pitfall:** weighted sets choose one alternative; ordered rolls coexist in that set. Each Move uses its own Wander or target selector. Use Replace to enter another behavior phase. Each invocation advances at most one neighboring step/contact. It can invoke Apply/Receive or receiver transport. No legal route or rejected contact blocks the complete attempt, keeping a paid Job ready and consuming an Interval pulse. Earlier movement and other Outcomes roll back with a later sibling rejection. These values replace only the definition’s Outcome table. Retain its inputs and optional availability Condition; duration and visibility remain on Production.

## Send a physical completion marker to another world Space

Schema: `ItemOutcomeSchema`.

```js
const notifyHome = {
  type: 'item', subject: 'item', itemUid: noticeUid,
  quantity: { min: 1, max: 1 }, placement: 'drop',
  target: { type: 'position', spaceUid: homeSpaceUid, x: 2, y: 1 }
};
```

**Pitfall:** both zero-based coordinates must fit the initial target dimensions when saving (selected Space definition). The anchor may be occupied; ordinary nearest-empty placement must still fit the complete quantity. Drop creates Items without invoking Apply/Receive. Use a conditional Interval or a later explicit interaction to consume a marker. A later runtime Space can shrink the Board; ordinary geometry and capacity rules still apply. Omit `target` and select an explicit global/Inventory/Previous `destination` to start nearest-free placement at the actual destination geometry center, without player navigation or a Space reset. Omitting `destination` uses the captured physical origin, even when a preceding Outcome navigates the player. Discover the actual home Space UID from project reads. To emit once, explicitly Remove or Replace the producer in the same Interval or Production result. Room revisits do not reset its state.

## An actor retires when that marker arrives

Schemas: `IntervalSchema`, `ConditionSchema`, `QuerySchema`, `RemoveOutcomeSchema`. The actor observes the marker through a Condition; this does not consume or change the marker. Bind that Condition and direct retirement Outcomes in the actor's `interval`. Preserve its other fields. The marker must be on the actor's Board at a positive distance.

```js
const noticeQuery = { selector: { type: 'item', itemUid: noticeUid }, distance: 'far' };
const retire = {
  uid: 'task-finished', intervalMs: 1000,
  available: noticePresentConditionUid,
  type: 'sequence', outcome: [
    { type: 'remove' }
  ]
};
```

First author `noticePresentConditionUid` with an exists Rule over noticeQuery. Add `retire` to the actor's `interval`, retaining its peers. For competing movement Intervals, require marker absence in their availability Conditions while preserving existing requirements and alternatives. The immediate attempt explicitly removes the actor while leaving the marker in place.

**Pitfall:** unavailable or blocked pulses apply no partial Outcomes and wait for the next full period. The next pulse is a fresh attempt with its own deterministic ordinal. Success and no-op do not disable a surviving owner. Explicit removal ends this actor’s timer; give the marker a separate purpose or cleanup route if it should not remain. Verify the resulting Runtime. Direct Outcomes own no input payment or Job.

## Atmosphere Outcome

Use `{ "type": "atmosphere", "atmosphereUid": "<existing UID>", "duration": 1 }` in an ordinary Item Outcome plan. It targets the exact captured physical-origin room, even while another room is viewed; navigation and placement anchors do not redirect it. It never edits shared definitions or initializes a destroyed instance. Global and two owned instances stay independent. Duration is 0–1440 game minutes, authored as HH:mm including 24:00. Zero switches immediately; nonzero commands use a fixed left-to-right front. Each source and target daily cycle continues its uniform full-window blend. A different selection starts from the previous target, allowing a visible jump; same target preserves progress even with duration zero. Ordered selections apply sequentially. Later failure rolls the owning attempt back. Exit/re-entry and save/load retain source/target/progress after the initiating Item is gone. Assignment advances no clock, Job or timer and introduces no extra simulation phase. Reset clears selection; Later Item Outcomes may select for the same rebuilt instance; destroyed instances stop their remaining table tail. Destruction removes exact state. Missing/deleted references reject without clearing authored choices. Graph `atmosphere-outcome` is an origin-local reference with exact operation/set/roll/leaf provenance, excluded from acquisition outputs. SQL `outcomes.atmosphere_uid` joins `atmospheres.uid`.

## Positioned Drop

Only `type: "item", subject: "item", placement: "drop"` supports `target: { type: "position", spaceUid, x, y }`. The address selects one cell in a global Space; an absent room initializes through ordinary destination admission. The separate `destination` field configures ordinary placement without a coordinate target.

The coordinates anchor ordinary nearest-empty placement; an occupied cell uses nearby free cells. The complete quantity must fit. Spawning never invokes Apply/Receive or Swap. Placement failure or a later blocked sibling rolls back all new identities, initialization and facts. Use a conditional Interval when another Item should respond to their presence. Self, Random and Inventory transport keep their own contracts. Graph retains the Space and coordinates without inferring a target Item.
