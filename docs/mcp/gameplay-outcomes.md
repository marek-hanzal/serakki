# Outcomes and compound recipes

## Outcome plans

Hint: Item Outcome, Move Outcome, Space Outcome, Reset Space Outcome, Roll Order

- `{ type: "sequence", outcome: [...] }` — applies Outcomes in order.
- `{ type: "roll", roll: [{ chance, outcome: [...] }, ...] }` uses one shared whole-percent `chance` per roll in authored order. Values span 0–100 and default to 100. Zero always skips and 100 always passes without a draw.
- `{ type: "roll-set", sets: [{ type: "sequence" | "roll", weight, available?, ... }, ...] }` picks one eligible set by integer weight. Each set's weight ranges from 1 to 128 and defaults to 1. When no set is eligible, nothing happens.
- Every Outcome accepts an optional `available` Condition UID.
- Order matters: a Space reset erases earlier outputs in that Space; later Outcomes see the new Board.
- Any blocked Outcome rolls back the whole attempt. A Production Job then retries; an Interval waits for its next pulse.

## Outcome reference

Hint: Outcome types item counter counter-transfer space space-reset time playlist atmosphere order move remove replace

| Outcome | Shape and effect |
| --- | --- |
| Drop | `{ type: "item", subject: "item", itemUid, quantity: { min, max }, placement: "drop" \| "random", destination?, target? }` creates new Items. |
| Drop Self | `{ type: "item", subject: "self", placement, destination? }` relocates Self with all its state. |
| Remove | `{ type: "remove" }` removes Self (never another Item). |
| Replace | `{ type: "replace", itemUid }` removes Self and creates a fresh `itemUid` instance in the same cell with its own defaults. |
| Counter | `{ type: "counter", counterUid, delta }` changes Self's Counter, clamped to its bounds. |
| Transfer Counter | `{ type: "counter-transfer", counterUid }` after a Replace in the same plan copies that Counter to the successor. |
| Move | `{ type: "move", target? }` steps Self once (`Move` below). |
| Order | Starts a recipe (`gameplay-lines`). |
| Space | `{ type: "space", space }` navigates the player to `{ type: "space", spaceUid }`, `{ type: "inventory", spaceUid }` (Self's room) or `"previous"`. |
| Reset Space | `{ type: "space-reset", spaceUid, targetSpaceUid? }` rebuilds a Space instance from definition `spaceUid`; omitted target is the origin Space. It does not move the player. |
| Time | `{ type: "time", timeOfDayMs }` (`gameplay-model`). |
| Playlist | `{ type: "playlist", playlistUid }` (below). |
| Atmosphere | `{ type: "atmosphere", atmosphereUid, durationMs }` (below). |

## Drop placement and destinations

Hint: Drop destination placement parent previous inventory position target capacity

- `placement: "drop"` fills the nearest free cell from the anchor; `"random"` starts from a random enabled cell, then nearest free.
- Without `destination` the anchor is the operation's own cell (the target's cell in Apply/Receive), even if an earlier Outcome navigated the player.
- `destination`: `{ type: "space", spaceUid }`, `"previous"`, `{ type: "parent" }` (out of the current Inventory, beside its owner) or `{ type: "inventory", spaceUid, owner: "self" | "interaction-target" }`. Placement then starts from the destination's centre.
- `owner: "interaction-target"` needs Apply/Receive. Drop Self cannot enter its own Inventory.
- Positioned Drop: `subject: "item"`, `placement: "drop"` and `target: { type: "position", spaceUid, x, y }` anchors at that cell of a global Space (not with `destination`). The coordinates must fit the Space definition.
- The whole quantity must fit, or the attempt is blocked. Dropping never triggers Apply/Receive.
- A destination Space that does not exist yet is created on demand.

## Remove and Replace

Hint: Remove Outcome, Exact Owner, Interval
Hint: Remove Replace Exact Self Apply/Receive Target Outcome

- Both act on Self only: the owner, or that branch's participant in Apply/Receive.
- After Remove or Replace, later Self Outcomes in the same plan (including Self Order) do nothing; they never retarget the successor.
- The successor starts fresh: no Counters, Intervals, Inventory or Job carry over, except Counters copied with Transfer Counter.
- An Interval never removes its owner implicitly; author Remove or Replace.

## Move

Hint: Move wander target step contact

- `{ type: "move" }` wanders one step; `target: <selector>` steps toward the nearest reachable matching Item in Self's Space.
- One invocation = at most one step. Diagonal steps need both side cells free; disabled cells and occupants block.
- Stepping into a matching Item performs one ordinary Apply/Receive contact.
- No legal step or a rejected contact blocks the whole attempt. No route is saved between pulses.
- For several steps per pulse, add several Move Outcomes or rolls.

## Background playlists

Hint: Playlist Outcome, Music

- `{ type: "playlist", playlistUid }` selects a global playlist when the attempt settles; music crossfades to a random track from it. Selecting the current playlist does nothing.
- An empty playlist means silence. `music.defaultPlaylistUid` only sets the new-game playlist.
- Referenced playlists cannot be deleted.

## Atmosphere Outcome

Hint: Atmosphere Outcome transition duration origin instance

- `{ type: "atmosphere", atmosphereUid, durationMs }` changes the Atmosphere of the operation's own Space instance only, even while the player views another room.
- `durationMs` is whole game milliseconds, up to 86,400,000 for one game day. Zero switches instantly. Re-selecting the current target does nothing.
- The selection survives save/load and the initiating Item's removal. Reset Space clears it.

## Weighted movement targets or one/two sequential hops

Hint: weighted roll-set movement hops wander target example

```js
const weightedMove = {
  type: 'roll-set',
  sets: [
    { type: 'sequence', weight: 70, outcome: [{ type: 'move' }] },
    { type: 'sequence', weight: 25, outcome: [{ type: 'move', target: { type: 'item', itemUid: sheepItemUid } }] },
    { type: 'sequence', weight: 5, outcome: [{ type: 'move', target: { type: 'item', itemUid: mineItemUid } }] }
  ]
};
const oneOrTwoHops = {
  type: 'roll',
  roll: [
    { chance: 100, outcome: [{ type: 'move' }] },
    { chance: 50, outcome: [{ type: 'move' }] }
  ]
};
```

Use either as an Interval plan or recipe `outcome`. A weighted set picks one alternative; rolls in one plan all run. Use Replace to switch to a different behavior phase.

## Send a physical completion marker to another world Space

Hint: marker notice positioned drop other Space

```js
const notifyHome = {
  type: 'item', subject: 'item', itemUid: noticeUid,
  quantity: { min: 1, max: 1 }, placement: 'drop',
  target: { type: 'position', spaceUid: homeSpaceUid, x: 2, y: 1 }
};
```

- To emit only once, Remove or Replace the producer in the same plan.
- Something must consume or react to the marker (an Interval or interaction), or it stays.

## An actor retires when that marker arrives

Hint: retire actor Interval Condition marker Remove

```js
// Condition noticePresentConditionUid: { type: 'range', query: { selector: { type: 'item', itemUid: noticeUid }, distance: 'far' }, min: 1 }
const retire = {
  uid: 2286017453, intervalMs: 1000,
  available: noticePresentConditionUid,
  type: 'sequence', outcome: [{ type: 'remove' }]
};
```

- Add `retire` to the actor's `interval`, keeping its peers. The marker must be on the actor's Board; the Condition only observes it.
- Gate competing movement Intervals on marker absence so the actor stops wandering first.
- The marker remains afterwards; give it its own cleanup if needed.
