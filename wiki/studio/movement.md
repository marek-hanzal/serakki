# Automatic Move and placement

**Move wanders an existing Item. Drop creates or transports Items.** Neither operation finds a walking route.

## Make a creature wander

1. Add an input-free Line to the creature.
2. Add **Outcomes → Guaranteed → Move** and choose **Move range**.
3. Assign that Line to **Behavior → Interval**, set the time between attempts, and Save.

| Move range | Destination cells |
| --- | --- |
| **Close** | Exactly one cell away, including diagonals. |
| **Near-Close** | One or two cells away. |
| **Near** | Exactly two cells away. |
| **Far** | Every other cell in this Space, including nearby cells. |

Move selects randomly among legal cells on the Item’s current Board. Disabled or claimed cells are excluded. It preserves the same Item’s identity and state.

## Occupied cells and failure

An empty candidate receives the Item. An occupied candidate needs a matching directional [Merge](merges.md); Move never swaps.

| Situation | What Move does |
| --- | --- |
| No legal destination | Succeeds without moving. |
| Candidate is busy or stateful and cannot accept the interaction | Tries another candidate. |
| Receiver transport cannot enter its full Inventory or unavailable destination | Tries another candidate; it leaves no newly initialized room behind. |
| Selected Merge has no eligible Line, refuses an Order, or cannot place its authored output | Blocks the entire owning attempt. It does not search for an easier destination. |

A dragged binding still wins over a receiver binding at the same cell, even when that dragged binding rejects. The fallback above does not try the receiver instead.

## Move while the player is dragging

Holding an Item keeps its canonical position at the original cell. Queries and incoming interactions still see it there. Its own automatic Moves are skipped, while jobs, timers, and other Outcomes continue. Skipped Moves do not replay when released.

## Drop placement is different

- **Drop - Local** searches nearest empty cells from its placement anchor.
- **Drop - Random** chooses an enabled origin, possibly occupied, then searches nearest empty cells. It does not place directly on an occupant.
- **Place → Item** creates new copies. **Place → Self** transports the existing copy, preserving its state and work.
- **Destination** can select another Space or Inventory. Transport does not navigate the player.

Ordinary Drop does not Merge merely because its anchor is occupied. For a positioned interaction, use **Place → Item**, choose **Drop - Local → Global Space**, and set **Drop origin X/Y**. After the complete quantity fits, spawned Items can Merge with the occupant at that exact address. They never Swap or search nearby occupants for a Merge.

> **Make room before spawning.** A positioned Drop still needs placement capacity first, even when its subsequent Merge would consume the new Item. A rejected nested Merge rolls back the entire spawn attempt.

Move uses Self’s live cell when applied; later Drop still uses its separately captured anchor. See [Outcome order and rollback](outcome-flow.md).
