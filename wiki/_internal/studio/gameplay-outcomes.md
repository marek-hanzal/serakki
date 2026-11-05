# Outcomes and compound recipes

## Outcomes

Hint: Item Outcome, Move Outcome, Space Outcome, Reset Space Outcome, Roll Order

Creation chooses **Outcome** or **Conditional outcome**, then the operation. Operation schemas (`MoveOutcomeSchema`, `ItemOutcomeSchema`, etc.) contain no eligibility fields. `ConditionalOutcomeSchema` derives the same strict shapes with both required `enable` and `disable` references, retaining flat paths. The editor cannot switch the chosen variant later. Existing examples with both references deliberately use the Conditional variant; omit both for an unconditional result.

Item Line Outcomes operate on exact Self. Space Lines have no Item Self. Item Drop (`type: "item", subject: "item", itemUid, quantity, placement`) creates new identities; Self Drop (`type: "item", subject: "self", placement`) relocates exactly one existing identity with all state and no quantity. `placement` is drop or random; random chooses an enabled origin, including occupied cells, then nearest empty placement. Both use optional `destination`: omitted for placement anchor, `{ type: "space", spaceUid }`, `"previous"`, or `{ type: "inventory", spaceUid, owner: "self" | "interaction-target" }`. `interaction-target` requires Apply/Receive; Self cannot enter its own Inventory. Missing destination/history or capacity rejects the attempt. Production and Reaction support Self Drop too.

Conditions retain the branch's own origin; Apply/Receive placement uses captured Target, while ordinary consumers use their own origin. Positioned Item Drop requires a global destination and `placement: "drop"`; first place the complete quantity, then check only the addressed cell for a source rule or receiver binding. No match retains placement; selected rejection rolls back. There is no Swap or neighbor search. Replace (`type: "replace", itemUid`) removes exact Board Self through ordinary cancellation and ownership cleanup, then creates a fresh independent identity at its released cell before unused materials return. Nothing transfers, including Counters, schedules, sequences, Default or Inventory rooms. Exact placement and every ordinary return must fit, otherwise the whole attempt rolls back. Later Self operations, including Self Order and Self-owned Inventory operations, keep the retired original ID and do nothing; Query and captured targets never follow the successor. Drop and other Outcomes continue from their captured origin.

Move (`{ type: "move", target? }`) advances actual Self. A missing target wanders among legal neighbors, while an Item/Group/Any target approaches the nearest reachable matching Board instance in the exact Space. Each invocation makes at most one neighboring step/contact; diagonal side cells must both be free. Occupancy, delivery leases, holes and masks apply. A contact uses one ordinary Apply/Receive with source-owned priority, without alternate retries. No legal route or rejected contact blocks the complete attempt. A held Self blocks before randomness. Retired exact Self is a no-op. Movement Conditions belong to the calling Line, Outcome set and Move Outcome. Each Move uses its own authored Destination/Target. A separate Lock Outcome keeps a weighted pool’s selected Line until its local unlock Condition passes; it is supported on Item and Space pools, with no Production use. No concrete runtime target or route is saved. See [movement](../../studio/movement.md).

Direct Sequence (`type: "sequence", outcome[]`) skips both selection and rolls, with only Line and leaf gates. Rolls (`type: "roll"`) use one root enable/disable pair. Weighted sets (`type: "roll-set"`) retain alternative sets; one available weighted set is chosen; if none qualifies, nothing is emitted. Each set explicitly chooses `type: "sequence"` with `outcome[]` or `type: "roll"` with `roll[]`. Rolls resolve in authored order, each with one shared `chance` from 0 to 1; 1 always passes without a random draw. One chance check gates its entire roll, and Outcome Conditions may discard results without rerolling. Order matters: a Space reset erases earlier Item outputs in its Space, while later outputs use the new Board. The last successful Space outcome wins. `space: "previous"` refers only to the last committed navigation; without one, it does nothing.

## Explicit removal

Hint: Remove Outcome, Exact Owner, Lifetime

`RemoveOutcomeSchema` is `{ type: 'remove' }`. It removes the operation's captured exact owner, with no selector, target Item UID or quantity. A Line attached to a Campfire can explicitly remove that Campfire; it cannot use this Outcome to select some other nearby Item.

Lifetime reaching zero is an event, not implicit removal. If an Item should disappear at that point, author Remove in its ending Line. Without it, the owner can remain with its other capabilities. An earlier transformation never retargets a later Remove to a newly created replacement.

## Background playlists

Hint: Playlist Outcome, Music

`PlaylistOutcomeSchema` authors `{ type: 'playlist', playlistUid? }`. `playlistUid` selects an exact named entry from `music.playlists`; omit it to return to the global `music.playlist`. The outcome changes one global, save-backed playlist selection when it settles. Audio smoothly crossfades to a random song from the new pool and continues ordinary shuffled playback. It is not a temporary Item-detail request. Selecting the current pool does not restart it. Referenced playlists must exist and cannot be deleted until their outcome references are removed.

## Compound recipes

These JavaScript fragments are authored values. Bind symbolic UIDs from current project reads, inspect each named schema, and apply them through revision-guarded Item/Line tools. Read `knowledge({ topic: "authoring-items" })` for saved write recipes. Preserve peer definitions and bindings.

## Weighted movement targets or one/two sequential hops

Schemas: `OutcomeTableSchema`, `MoveOutcomeSchema`, `RollSchema`.

```js
const weightedMove = {
  type: 'roll-set',
  sets: [[70, undefined], [25, { type: 'item', itemUid: sheepItemUid }], [5, { type: 'item', itemUid: mineItemUid }]].map(([weight, target]) => ({
    type: 'sequence', weight, enable: alwaysConditionUid, disable: neverConditionUid,
    outcome: [{ type: 'move', target, enable: alwaysConditionUid, disable: neverConditionUid }]
  }))
};
const oneOrTwoHops = {
  type: 'roll', enable: alwaysConditionUid, disable: neverConditionUid,
  roll: [
    { chance: 1, outcome: [{ type: 'move', enable: alwaysConditionUid, disable: neverConditionUid }] },
    { chance: 0.5, outcome: [{ type: 'move', enable: alwaysConditionUid, disable: neverConditionUid }] }
  ]
};
```

**Pitfall:** weighted sets choose one alternative; ordered rolls coexist in that set. Each Move uses its own Wander or target selector; only an explicit Lock Outcome retains the selected Line in its weighted consumer pool. Each invocation advances at most one neighboring step/contact. It can invoke Apply/Receive or receiver transport. No legal route or rejected contact blocks the complete attempt, keeping a paid Job ready and consuming an Interval pulse. Earlier movement, payments and new Locks roll back with a later sibling rejection. An existing Lock released by a true Unlock Condition stays released even when that attempt fails. These values replace only the definition’s Outcome table. Retain its inputs and enable/disable pair; duration, Default and visibility remain on Production.

## Send a physical completion marker to another world Space

Schema: `ItemOutcomeSchema`.

```js
const notifyHome = {
  type: 'item', subject: 'item', itemUid: noticeUid,
  quantity: { min: 1, max: 1 }, placement: 'drop', destination: { type: 'space', spaceUid: homeSpaceUid },
  position: { x: 2, y: 1 }, enable: alwaysConditionUid, disable: neverConditionUid
};
```

**Pitfall:** both zero-based coordinates must fit the initial target dimensions when saving (selected Space definition). The selected origin may be occupied. Ordinary placement and its full-quantity capacity check happen first; the new Items then attempt Apply/Receive against a different occupant at the authored address. Keep at least one free cell for one output even if its Apply/Receive consumes it. No matching rule retains ordinary placement; a matching Apply/Receive that cannot settle blocks the owning attempt. Production may await its result under normal completion policy, while a blocked timer event is consumed without automatic retry. Placement-born interactions and nested Move/reaction interactions share a finite work allowance; exhaustion leaves ordinary placement in place. A later runtime Space can shrink the Board; ordinary nearest-empty placement still applies, with unchanged pending/discard capacity rules. Omit `position` with an explicit global/Inventory/Previous destination to start nearest-free placement at the actual destination geometry center, without portal introspection, portal RNG, player navigation or a Space reset; capacity still matters. Arrival alone does not run Receive. Omitting `destination` uses the captured physical origin, even when a preceding outcome navigates the player. Discover the actual home Space UID from project reads. To emit once, use a one-shot Lifetime response, or explicitly Remove the producer as part of its intended Production result. Room revisits do not reset its state. The marker must have a consumer in its destination Space.

## An actor retires when that marker arrives

Schemas: `ReactionSchema`, `LineSchema`, `RuleSetSchema`, `ConditionSchema`, `QuerySchema`, `RemoveOutcomeSchema`. The actor observes the marker through a Condition; this does not consume or change the marker. Bind that Condition and the retirement Line in the actor's `reactions`. Preserve its other fields. The marker must be on the actor's Board at a positive distance.

```js
const noticeQuery = { selector: { type: 'item', itemUid: noticeUid }, distance: 'far' };
const retire = {
  uid: 'line:task-finished', title: 'Task finished',
  enable: noticePresentConditionUid, disable: neverConditionUid,
  input: [],
  outcome: { type: 'sequence', outcome: [
    { type: 'remove', enable: alwaysConditionUid, disable: neverConditionUid }
  ] }
};
```

First author `noticePresentConditionUid` with an exists Rule over noticeQuery. Add retire to the actor's definitions and `{ uid: 'reaction:task-finished', title: 'Task finished', conditionUid: noticePresentConditionUid, lines: [{ lineUid: retire.uid, weight: 1 }] }` to its `reactions`. For competing movement Lines use that Condition as Disable, preserving existing veto alternatives. The immediate attempt explicitly removes the actor while leaving the marker in place. An absent Outcome would leave the actor unchanged and still settle a successful no-op.

**Pitfall:** a Reaction remains waiting while its Condition is true and no candidate can settle. A blocked attempt applies no partial inputs or Outcomes, and retries at most once per fixed step. False cancels/rearms the activation; after success it must become false before another true can open a new one. This Line settles immediately without creating a request, Job, buffer or delivery. Explicit removal is what makes the actor disappear, so verify the resulting Runtime. Give the marker a separate purpose or cleanup route if it should not remain on the Board. Omit an absent Outcome table instead of saving an empty array.

## Atmosphere Outcome

Use `{ "type": "atmosphere", "atmosphereUid": "<existing UID>", "enable": "<local true Condition UID>", "disable": "<local false Condition UID>" }` in an ordinary Item or Space Line. It targets the exact captured physical-origin room, even while another room is viewed; navigation and placement anchors do not redirect it. It never edits shared definitions or initializes a destroyed instance. Global and two owned instances stay independent. The uniform transition lasts one game minute; a different selection freely retargets the current mixture, same target preserves progress, and ordered unstarted choices end at the final target. Later failure rolls the owning attempt back. Exit/re-entry and save/load retain source/target/progress after the initiating Item is gone. Assignment advances no clock, Job or timer and introduces no extra Condition/Reaction phase. Reset clears selection; Item rolls may subsequently select for the same rebuilt instance, while retired Space generations stop their tail. Destruction removes exact state. Missing/deleted references reject without clearing authored choices. Graph `atmosphere-outcome` is an origin-local reference with exact operation/set/roll/leaf provenance, excluded from acquisition outputs. SQL `outcomes.atmosphere_uid` joins `atmospheres.uid`.

## Targeted Drop

Only `type: "item", subject: "item", placement: "drop"` supports targeting. Keep the existing global `destination` plus `position` for coordinates. Alternatively omit both and use `target: { type: "query", query: { selector, distance } }` for the nearest matching Board Item from the actual action origin, or `target: { type: "space", spaceUid, selector }` for one matching Item in that actual global instance. The selector is the shared Item / Group / Any selector. Local ties use Manhattan distance then y/x/ID; remote uses y/x/ID with no distance or fake origin. A missing room initializes transactionally at first-use application, then selects one real Board Item. Earlier sibling initialization is reused without reset; later first-use Drops may select earlier results. Existing-room targets remain pinned, with no stale-target fallback. Initialization and its facts roll back with any later block.

The complete quantity must fit through ordinary placement before only the first new identity attempts standard Apply/Receive. No rule means ordinary spawn; remaining siblings never retry. Exact Item targets retain identity, definition and cell: disappearance or movement/replacement blocks the entire attempt rather than selecting another match. A selected Apply/Receive rejection rolls back all siblings, payments and facts. Full Board rejection precedes Apply/Receive. Coordinate targeting reads its addressed cell; an empty cell does not trigger an interaction. A waiting Reaction resolves a new target on its ordinary retry. Self, Random and Inventory transport keep their own contracts. Graph's `drop-target` is an authored reference, never a produced Item.
