# Movement and placement

**A [Move](../glossary.md#move) [Outcome](../glossary.md#outcome) advances an existing [Item](../glossary.md#item) by one neighboring step or contact.** Author it in [Production](../glossary.md#production) or an [Interval](../glossary.md#interval), set its destination and choose how often the Item should attempt it. [Apply](../glossary.md#apply)/[Receive](../glossary.md#receive) branches cannot contain Move.

## Make a creature wander

1. Open **Behavior → [Interval](../glossary.md#interval) → Create interval** and set **Period (mm:ss)** to **1**.
2. Choose **View outcomes → Create outcome → [Move](../glossary.md#move)**.
3. Keep **Destination → Wander** and save. Use **[Available](../glossary.md#available)** on the Interval or [Outcome](../glossary.md#outcome) to add a movement requirement.

Each invocation chooses one legal neighboring cell, including diagonals only when both side cells are free. Disabled cells, holes and occupants block the route. An occupied neighbor can be chosen when it has a matching ordinary [Apply / Receive](interactions.md). Movement preserves exact identity and state.

## Approach a target

Choose **Destination → Target** on the [Move](../glossary.md#move) [Outcome](../glossary.md#outcome) and select an [Item](../glossary.md#item), [Group](../glossary.md#group) or Any. Move searches all matching [Board](../glossary.md#board) Items in [Self](../glossary.md#self)’s exact [Space](../glossary.md#space) and approaches the nearest reachable one. An unreachable nearer match does not hide a reachable farther match. Every neighboring step costs one, including diagonals; equal targets and first steps use row, then column order. Other occupants are obstacles and targets cannot be walked through. Only the exact Self instance is excluded; another instance of its definition may be a target.

Each invocation searches again from Self’s current cell. No path or concrete target is saved. At contact, one ordinary [Apply](../glossary.md#apply)/[Receive](../glossary.md#receive) is attempted. Without a matching interaction, Self waits beside the target. This does not implicitly swap or consume either participant.

## Conditions and probability

The calling [Production](../glossary.md#production) or [Interval](../glossary.md#interval), the [Outcome](../glossary.md#outcome) set and the [Move](../glossary.md#move) Outcome may each own an [Available](../glossary.md#available) [Condition](../glossary.md#condition). Use [weighted Outcome sets](../glossary.md#weighted-sets) for alternative destinations and [Chance](../glossary.md#roll-and-chance) rolls for optional movement. Destination and target belong directly to each Move. Each invocation uses its own authored destination. Use [Replace](../glossary.md#replace) to enter a phase with a different movement plan. Move contact runs ordinary [Apply](../glossary.md#apply)/[Receive](../glossary.md#receive) with each participant’s exact [Self](../glossary.md#self). Those branches can use every other Outcome, including [Drop](../glossary.md#drop) Self, but cannot start another Move.

## Blocked attempts

No legal route, an unavailable contact or a rejected selected [Apply](../glossary.md#apply)/[Receive](../glossary.md#receive) blocks the whole owning attempt. [Move](../glossary.md#move) does not try another candidate after rejection. A ready paid [Job](../glossary.md#job) waits without charging again; [Interval](../glossary.md#interval) consumes its pulse. A retired [Self](../glossary.md#self) remains a no-op.

A blocked attempt rolls back earlier movement and world changes in that attempt. The selected contact belongs to that same atomic attempt. Triggering movement through a later [Production](../glossary.md#production) completion or Interval pulse starts a separate attempt with its own time and rollback boundary. A [held Item](../glossary.md#held-item) still occupies its original cell and remains visible to Rules, but cannot move or take part in contact interactions until released. Move routes around held occupants and excludes them as actionable targets. Other independent work continues. Release creates no catch-up Moves. [See what keeps running during a drag.](interactions.md#while-an-item-is-held)

## Drop placement is different

- **[Drop - Local](../glossary.md#drop)** searches nearest empty cells from its placement anchor.
- **Drop - Random** chooses an enabled origin, possibly occupied, then searches nearest empty cells. It does not place directly on an occupant.
- **Place → [Item](../glossary.md#item)** creates new copies. **Place → [Self](../glossary.md#self)** transports the existing copy, preserving its state and work.
- **Destination** can select another [Space](../glossary.md#space) or [Inventory](../glossary.md#inventory). Transport does not navigate the player.

## Choose a Drop anchor

For **[Drop - Local](../glossary.md#drop) → Place → [Item](../glossary.md#item)**, choose **Target**:

| Target | Choose |
| --- | --- |
| **None** | Ordinary placement at the selected Destination, with no [Apply](../glossary.md#apply) / [Receive](../glossary.md#receive). |
| **Position** | A **Global [Space](../glossary.md#space)** and **Drop origin X/Y** for nearest-free placement. |


**The whole quantity must fit through ordinary nearest-empty placement.** The coordinates are its placement anchor; an occupied anchor uses nearby free cells. Spawning never invokes Apply / Receive or Swap. Use a conditional [Interval](../glossary.md#interval) when the destination should respond to a new marker.

> **Make room before spawning.** The complete quantity needs enough free cells. Insufficient capacity or a later blocked [Outcome](../glossary.md#outcome) rolls back every copy and earlier change in the same attempt.

[Move](../glossary.md#move) uses [Self](../glossary.md#self)’s live cell when applied; later Drop still uses its separately captured anchor. See [Outcome order and rollback](outcome-flow.md).
