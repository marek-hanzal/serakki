# Movement and placement

**A Move Outcome advances an existing Item by one neighboring step or contact.** Author it in Production or an Interval, set its destination and choose how often the Item should attempt it. Apply/Receive branches cannot contain Move.

## Make a creature wander

1. Open **Behavior → Interval → Create interval** and set **Period (mm:ss)** to **1**.
2. Choose **View outcomes → Create outcome → Move**.
3. Keep **Destination → Wander** and save. Use **Available** on the Interval or Outcome to add a movement requirement.

Each invocation chooses one legal neighboring cell, including diagonals only when both side cells are free. Disabled cells, holes and occupants block the route. An occupied neighbor can be chosen when it has a matching ordinary [Apply / Receive](interactions.md). Movement preserves exact identity and state.

## Approach a target

Choose **Destination → Target** on the Move Outcome and select an Item, Group or Any. Move searches all matching Board Items in Self’s exact Space and approaches the nearest reachable one. An unreachable nearer match does not hide a reachable farther match. Every neighboring step costs one, including diagonals; equal targets and first steps use row, then column order. Other occupants are obstacles and targets cannot be walked through. Only the exact Self instance is excluded; another instance of its definition may be a target.

Each invocation searches again from Self’s current cell. No path or concrete target is saved. At contact, one ordinary Apply/Receive is attempted. Without a matching interaction, Self waits beside the target. This does not implicitly swap or consume either participant.

## Conditions and probability

The calling Production or Interval, the Outcome set and the Move Outcome may each own an Available Condition. Use weighted Outcome sets for alternative destinations and Chance rolls for optional movement. Destination and target belong directly to each Move. Each invocation uses its own authored destination. Use Replace to enter a phase with a different movement plan. Move contact runs ordinary Apply/Receive with each participant’s exact Self. Those branches can use every other Outcome, including Drop Self, but cannot start another Move.

## Blocked attempts

No legal route, an unavailable contact or a rejected selected Apply/Receive blocks the whole owning attempt. Move does not try another candidate after rejection. A ready paid Job waits without charging again; Interval consumes its pulse. A retired Self remains a no-op.

A blocked attempt rolls back earlier movement and world changes in that attempt. The selected contact belongs to that same atomic attempt. Triggering movement through a later Production completion or Interval pulse starts a separate attempt with its own time and rollback boundary. Holding Self blocks its whole Move attempt before randomness. Its canonical original cell remains visible to queries and incoming interactions. Other independent work continues. Release creates no catch-up Moves; Remove or Replace ends the exact drag.

## Drop placement is different

- **Drop - Local** searches nearest empty cells from its placement anchor.
- **Drop - Random** chooses an enabled origin, possibly occupied, then searches nearest empty cells. It does not place directly on an occupant.
- **Place → Item** creates new copies. **Place → Self** transports the existing copy, preserving its state and work.
- **Destination** can select another Space or Inventory. Transport does not navigate the player.

## Choose a Drop anchor

For **Drop - Local → Place → Item**, choose **Target**:

| Target | Choose |
| --- | --- |
| **None** | Ordinary placement at the selected Destination, with no Apply / Receive. |
| **Position** | A **Global Space** and **Drop origin X/Y** for nearest-free placement. |


**The whole quantity must fit through ordinary nearest-empty placement.** The coordinates are its placement anchor; an occupied anchor uses nearby free cells. Spawning never invokes Apply / Receive or Swap. Use a conditional Interval when the destination should respond to a new marker.

> **Make room before spawning.** The complete quantity needs enough free cells. Insufficient capacity or a later blocked Outcome rolls back every copy and earlier change in the same attempt.

Move uses Self’s live cell when applied; later Drop still uses its separately captured anchor. See [Outcome order and rollback](outcome-flow.md).
