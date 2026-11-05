# Spaces, Inventories and player routes

## Spaces

Hint: Space, Board

Each Space definition owns dimensions and a disabled-cell `mask`; empty mask enables the full rectangle. Every instance shares that geometry while retaining independent contents. Disabled cells cannot hold Items or delivery-origin reservations and cannot be movement, transport or production destinations. They are receiving-surface holes, not walls or pathfinding obstacles along the current hop animation. Each Space instance is an isolated Board with its own contents. All Spaces continue simulating, including those the player is not currently viewing.

## Inventories

Hint: Item Instance, Space

An Inventory is a Space owned by one Item instance: two boxes never share contents. Each instance creates at most one room per Space UID, initialized on first use and preserved on later visits. Destroying the owner recursively destroys its Inventories and their contents. Nested or self-referential Inventories are allowed.

## Space Line behavior

Hint: Space Reactions Interval Lifetime Origin Inputs

A Space owns its own `lines`, `conditions`, `reactions`, `interval` and `lifetime`. Every initialized global or Inventory instance runs independent saved timer/Reaction state, including offscreen; re-entry adds no consumer. Reset replaces that exact execution generation, and Inventory destruction discards it. Lifetime is one countdown-to-attempt, never implicit room removal. Interval skips unavailable or blocked pulses; Reactions retain their normal waiting policy and share the Item/Space wave budget.

Space material inputs select direct Board candidates and query Counter inputs pay one exact Item instance through ordinary immediate atomic planning. Item timers share this immediate input policy and additionally support exact Self Counter costs. Space has no Self Item, own Counters or implied Inventory owner. Use Item Drop with `subject: "item"`, queried Counter operations, global/Previous navigation, Space reset, Time, Playlist and Lock for the current weighted pool. Self Drop, Move, Remove, Replace, Counter Self and Inventory destinations reject canonical admission.

`origin: { x, y }` is one common spatial reference for this Space definition. Omission selects `floor(width/2), floor(height/2)` from the executing instance's active geometry. Active consumers require an enabled cell; a masked center needs an explicit enabled origin. Origin occupies nothing, selects no implicit Item and never falls back to another cell. Ordinary output placement keeps its own search policy.

## Board Spaces

Hint: Start Space, Space Outcome, Inventory, Board Capacity

A Space definition owns its UID, title, dimensions, starting Items and required Atmosphere. It has no global/Inventory mode. `start.currentSpaceUid` selects the initial global instance and must occur in `start.initialSpaceUids`, the explicit list initialized at game start. Other global instances initialize on first successful use; Inventories initialize lazily per exact owning Item and Space UID. Every existing instance simulates, whether global or Inventory and whether visible or unseen. Re-entry preserves state; only explicit Reset Space rebuilds an instance. Invalid definitions or stale instances reject domain admission; there is no undefined-room fallback.

A Reset Space outcome can replace an instance's Board while the player is elsewhere. Replacement destroys that instance's Items and work, then creates fresh Items without navigating. Board area is a gameplay resource: leave cells for outputs, deliveries, returned inputs, and movement. A full Board can block an otherwise valid interaction; rebuilding from another Space definition can tighten or expand those possibilities.

# Operations

## Compound recipe

These JavaScript fragments are authored values. Bind symbolic UIDs from current project reads, inspect each named schema, and apply them through revision-guarded Item/Line tools. Read `knowledge({ topic: "authoring-items" })` for saved write recipes. Preserve peer definitions and bindings.

## A portable container with separate Item and player routes

Schemas: `InteractionSchema`, `SpaceDestinationSchema`, `SpaceOutcomeSchema`, `LineSchema`, `ProductionSchema`.

```js
const destination = { type: 'inventory', spaceUid: bagSpaceUid };
const carryIntoBag = {
  uid: carryIntoBagLineUid, title: 'Carry into bag', input: [],
  enable: alwaysConditionUid, disable: neverConditionUid,
  outcome: { "type": "roll-set", "sets": [{ weight: 1, enable: alwaysConditionUid, disable: neverConditionUid, roll: [{
    chance: 1, outcome: [{ type: 'item', subject: 'self', placement: 'drop', destination: { ...destination, owner: 'interaction-target' }, enable: alwaysConditionUid, disable: neverConditionUid }]
  }] }] }
};
const bagTransport = { uid: bagInteractionUid, on: 'receive', selector: { type: 'any' }, dragged: [{ lineUid: carryIntoBag.uid, weight: 1 }] };
const enterBag = {
  uid: 'line:open-bag', title: 'Open bag',
  enable: alwaysConditionUid, disable: neverConditionUid,
  input: [],
  outcome: { "type": "roll-set", "sets": [{ weight: 1, enable: alwaysConditionUid, disable: neverConditionUid, roll: [{
    chance: 1, outcome: [{ type: 'space', space: destination, enable: alwaysConditionUid, disable: neverConditionUid }]
  }] }] }
};
const carryOutside = {
  ...carryIntoBag, uid: carryOutsideLineUid, title: 'Carry outside',
  outcome: { "type": "roll-set", "sets": [{ weight: 1, enable: alwaysConditionUid, disable: neverConditionUid, roll: [{
    chance: 1, outcome: [{ type: 'item', subject: 'self', placement: 'drop', destination: 'previous', enable: alwaysConditionUid, disable: neverConditionUid }]
  }] }] }
};
const windowTransport = { uid: windowInteractionUid, on: 'receive', selector: { type: 'any' }, dragged: [{ lineUid: carryOutside.uid, weight: 1 }] };
const leaveBag = {
  uid: 'line:look-outside', title: 'Look outside',
  enable: alwaysConditionUid, disable: neverConditionUid,
  input: [],
  outcome: { "type": "roll-set", "sets": [{ weight: 1, enable: alwaysConditionUid, disable: neverConditionUid, roll: [{
    chance: 1, outcome: [{ type: 'space', space: 'previous', enable: alwaysConditionUid, disable: neverConditionUid }]
  }] }] }
};
const enterBagProduction = {
  uid: openBagProductionUid, lineUid: enterBag.uid,
  runtimeMs: 0, default: true, ui: 'simple',
  show: alwaysConditionUid, hide: neverConditionUid
};
const leaveBagProduction = {
  ...enterBagProduction,
  uid: lookOutsideProductionUid, lineUid: leaveBag.uid
};
```

Put `bagTransport` in the bag’s `interactions` array, `carryIntoBag` and `enterBag` in its `lines`, and `enterBagProduction` in `production.lines` with the intended queue capacity. Put `windowTransport`, `carryOutside`, `leaveBag` and `leaveBagProduction` on the Inventory window Item in their corresponding fields. Keep only one Default per Item Production; retain existing peer definitions and bindings when replacing arrays.

**Pitfall:** receiver-owned transport moves the incoming Item; a Space outcome moves the player. The room is lazy and keyed by exact owner instance plus Space UID. Later use preserves its contents and identities. Destroying the bag recursively destroys the room and its contents. Use the same Space UID for Inventory navigation and transport on one exact owner. All existing global and Inventory instances keep simulating while unseen. `previous` is the last committed navigation, not a return stack; a route through several rooms needs an intentional return design.
