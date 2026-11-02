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

An empty candidate receives the Item. An occupied candidate needs a matching [Apply / Receive](interactions.md); Move never swaps.

| Situation | What Move does |
| --- | --- |
| No legal destination | Succeeds without moving. |
| Candidate is busy or stateful and cannot accept the interaction | Tries another candidate. |
| Receiver transport cannot enter its full Inventory or unavailable destination | Tries another candidate; it leaves no newly initialized room behind. |
| Selected Apply / Receive has no eligible Line, refuses an Order, or cannot place its authored output | Blocks the entire owning attempt. It does not search for an easier destination. |

A dragged binding still wins over a receiver binding at the same cell, even when that dragged binding rejects. The fallback above does not try the receiver instead.

## Move while the player is dragging

Holding an Item keeps its canonical position at the original cell. Queries and incoming interactions still see it there. Its own automatic Moves are skipped, while jobs, timers, and other Outcomes continue. Skipped Moves do not replay when released.

Remove or Replace ends that exact drag. A replacement is a fresh copy and does not inherit the hold.

## Drop placement is different

- **Drop - Local** searches nearest empty cells from its placement anchor.
- **Drop - Random** chooses an enabled origin, possibly occupied, then searches nearest empty cells. It does not place directly on an occupant.
- **Place → Item** creates new copies. **Place → Self** transports the existing copy, preserving its state and work.
- **Destination** can select another Space or Inventory. Transport does not navigate the player.

## Target one interaction

For **Drop - Local → Place → Item**, choose **Target**:

| Target | Choose |
| --- | --- |
| **None** | Ordinary placement at the selected Destination, with no Apply / Receive. |
| **Position** | A **Global Space** and **Drop origin X/Y**. Interact with that cell’s current occupant. An empty cell just receives ordinary placement. |
| **Query** | An Item or Group and **Search area** in the action’s Space. Select the nearest matching Board Item from the action’s actual origin. |
| **Space** | A global **Space** and an Item or Group. Select its first matching Board Item by row, then column. |

Query candidates are ordered by horizontal plus vertical distance, with row/column order breaking ties. Search area keeps its usual diagonal-inclusive ranges. Its search origin is independent of the Drop’s placement anchor. Held ingredients are not targets.

**The whole quantity is placed first. Only its first newly placed Item attempts one Apply / Receive with the target.** Remaining copies do not retry. No matching Apply / Receive means ordinary spawn succeeds; no Swap or nearby-target search is implied.

Query and Space capture one exact Item. If it is missing, moved, replaced, or no longer in its Space when used, the complete attempt blocks; another match never substitutes. A waiting Reaction searches again on its next attempt. Position instead uses the addressed cell’s current occupant.

### First use of a remote Space

**Target → Space** can initialize an unvisited global room from its starting layout before selecting a real target. Initialization, placement, and Apply / Receive commit together. If an earlier result already initialized that room, its current contents are reused.

Existing-room targets are captured before results apply. A first-use remote Drop selects once when it runs, so a later first-use Drop can see earlier results. Any later block also undoes the new room.

> **Make room before spawning.** The complete quantity needs placement capacity even when Apply / Receive could free a cell. A rejected selected Apply / Receive rolls back every copy, payment, and earlier Outcome.

Move uses Self’s live cell when applied; later Drop still uses its separately captured anchor. See [Outcome order and rollback](outcome-flow.md).
