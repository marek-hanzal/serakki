# Spaces, Inventories and player routes

## Spaces

Hint: Space, Board

- A Space definition owns its UID, title, optional description, size, disabled-cell `mask`, starting Items (`board`) and required Atmosphere. It has no global/Inventory mode; the address decides.
- Disabled cells hold no Items and are never placement, movement or production destinations.
- Every instance is an isolated Board, and every existing instance keeps simulating, viewed or not.
- Board area is a gameplay resource: leave free cells for outputs and movement. A full Board blocks otherwise valid work.

## Inventories

Hint: Item Instance, Space

- An Inventory is a Space instance owned by one Item instance: two bags never share contents.
- Each owner gets at most one room per Space UID, created on first use and preserved afterwards.
- Destroying the owner recursively destroys its Inventories and their contents. Nesting and self-reference are allowed.

## Board Spaces

Hint: Start Space, Space Outcome, Inventory, Board Capacity

- `start.initialSpaceUids` are global instances created at game start; `start.currentSpaceUid` is where the player begins.
- Other global instances are created on first successful use; Inventories on first use per owner and Space UID.
- Re-entry keeps state. Only a Reset Space Outcome rebuilds an instance (destroying its Items and work) and it never moves the player.
- `"previous"` is the last committed navigation, not a return stack. A route through several rooms needs explicit return destinations.

## A portable container with separate Item and player routes

Hint: bag container Inventory portal transport Receive Drop Self previous

Schemas: `InteractionSchema`, `SpaceOutcomeSchema`, `ItemOutcomeSchema`, `ProductionLineSchema`.

```js
// On the bag Item: dropping any Item onto it moves that Item into this bag's room.
const bagTransport = { uid: bagInteractionUid, on: 'receive', selector: { type: 'any' },
  dragged: { type: 'sequence', outcome: [
    { type: 'item', subject: 'self', placement: 'drop',
      destination: { type: 'inventory', spaceUid: bagSpaceUid, owner: 'interaction-target' } }
  ] } };
// On the bag Item: clicking it takes the player inside (ui/trigger "action").
const openBag = { uid: openBagProductionUid, title: 'Open bag', runtimeMs: 0, ui: 'simple', input: [],
  outcome: { type: 'sequence', outcome: [{ type: 'space', space: { type: 'inventory', spaceUid: bagSpaceUid } }] } };

// On a window Item placed inside the bag Space: Items dropped on it go back out.
const windowTransport = { uid: windowInteractionUid, on: 'receive', selector: { type: 'any' },
  dragged: { type: 'sequence', outcome: [
    { type: 'item', subject: 'self', placement: 'drop', destination: { type: 'parent' } }
  ] } };
// On the window Item: clicking it returns the player.
const lookOutside = { uid: lookOutsideProductionUid, title: 'Look outside', runtimeMs: 0, ui: 'simple', input: [],
  outcome: { type: 'sequence', outcome: [{ type: 'space', space: 'previous' }] } };
```

- Add each rule to its Item with an `interactions` `create` edit and put each recipe as the only entry of `production.lines`; set `ui` and `trigger` to `"action"` on both Items. Keep existing peers.
- Receiver transport moves the dropped Item; a Space Outcome moves the player. They are independent.
- `destination: { type: "parent" }` places the Item beside the bag in whatever Space the bag currently is, even after the bag moved. `"previous"` would follow the player's navigation instead.
- The room belongs to the exact bag instance; use the same Space UID for navigation and transport.
