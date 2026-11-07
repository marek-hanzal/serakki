# Movement and placement

**A Move Outcome advances an existing Item by one neighboring step or contact.** Set its destination directly on the Outcome; the Line owns its Inputs, while its consumer owns timing and availability.

## Make a creature wander

1. Open **Behavior → Interval**, enable it, and set the time between attempts.
2. Choose **View lines → Create Line**. Under **Direct outcomes**, add **Move**.
3. Keep **Destination → Wander**, leave Inputs empty, and save. Use **Available** on the Line or Outcome to add a movement requirement.

Each invocation chooses one legal neighboring cell, including diagonals only when both side cells are free. Disabled cells, holes and occupants block the route. An occupied neighbor can be chosen when it has a matching ordinary [Apply / Receive](interactions.md). Movement preserves exact identity and state.

## Approach a target

Choose **Destination → Target** on the Move Outcome and select an Item, Group or Any. Move searches all matching Board Items in Self’s exact Space and approaches the nearest reachable one. An unreachable nearer match does not hide a reachable farther match. Every neighboring step costs one, including diagonals; equal targets and first steps use row, then column order. Other occupants are obstacles and targets cannot be walked through. Only the exact Self instance is excluded; another instance of its definition may be a target.

Each invocation searches again from Self’s current cell. No path or concrete target is saved. At contact, one ordinary Apply/Receive is attempted. Without a matching interaction, Self waits beside the target. This does not implicitly swap or consume either participant.

## Conditions and probability

The calling Production or weighted Line, the Outcome set and the Move Outcome may each own an Available Condition. Use weighted Outcome sets for alternative destinations and Chance rolls for optional movement. Destination and target belong directly to each Move. Each invocation uses its own authored destination. To keep choosing one Line, add a **Lock** Outcome with an **Unlock when** Condition; see [Line selection](outcomes.md#keep-a-line-selected). Apply/Receive uses its explicit actual Self, including a counterparty.

## Blocked attempts

No legal route, an unavailable contact or a rejected selected Apply/Receive blocks the whole owning attempt. Move does not try another candidate after rejection. A ready paid Job waits without charging again; Interval consumes its pulse; an interaction rejects. A retired Self remains a no-op.

A blocked attempt rolls back earlier sibling movement, payments, all Lock changes and world changes together. An existing Lock released by Unlock is restored too, including during a nested contact whose enclosing attempt later blocks. Holding Self blocks its whole Move attempt before randomness. Its canonical original cell remains visible to queries and incoming interactions. Other independent work continues. Release creates no catch-up Moves; Remove or Replace ends the exact drag.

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

Query candidates are ordered by horizontal plus vertical distance, with row/column order breaking ties. Search area keeps its usual diagonal-inclusive ranges. Its search origin is independent of the Drop’s placement anchor. All living Items remain Board targets under the ordinary selector policy.

**The whole quantity is placed first. Only its first newly placed Item attempts one Apply / Receive with the target.** Remaining copies do not retry. No matching Apply / Receive means ordinary spawn succeeds; no Swap or nearby-target search is implied.

Query and Space capture one exact Item. If it is missing, moved, replaced, or no longer in its Space when used, the complete attempt blocks; another match never substitutes. A waiting Reaction searches again on its next attempt. Position instead uses the addressed cell’s current occupant.

### First use of a remote Space

**Target → Space** can initialize an unvisited global room from its starting layout before selecting a real target. Initialization, placement, and Apply / Receive commit together. If an earlier result already initialized that room, its current contents are reused.

Existing-room targets are captured before results apply. A first-use remote Drop selects once when it runs, so a later first-use Drop can see earlier results. Any later block also undoes the new room.

> **Make room before spawning.** The complete quantity needs placement capacity even when Apply / Receive could free a cell. A rejected selected Apply / Receive rolls back every copy, payment, and earlier Outcome.

Move uses Self’s live cell when applied; later Drop still uses its separately captured anchor. See [Outcome order and rollback](outcome-flow.md).
