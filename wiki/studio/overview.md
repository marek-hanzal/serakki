# Start in Studio

**Make one Item do one useful thing.** You can expand the world after that works.

## Your first test

1. In **Items**, create **Fruit**, choose its picture under **Visuals → Artwork**, and **Save**.
2. Create a second Item named **Tree** and choose its picture.
3. Open **Logic → Lines** and use **+** to add a Line. Name it **Grow fruit**.
4. In that Line’s **Outcomes**, add one outcome set and a **Guaranteed** roll. Add **Drop - Local** and choose the fruit Item to create.
5. Open **Behavior → Production**, enable it, and add a binding for **Grow fruit**. Select **Default** and set **Duration (seconds)** to **0** for an instant test.
6. **Save** the Item, place it on a Space’s Board, and [try its Production](board.md).

Keep the default Enable and Disable selections for this first test. Leave Inputs empty.

> **A Line does not start itself.** Production, a timer, a Reaction, or an Apply / Receive must use it.

## Where to go next

- [Items and Spaces](authoring.md) — create and arrange the pieces.
- [Set up a world](project.md) — choose the starting scene and introduce it.
- [Actions and timing](gameplay.md) — choose how they start.
- [Counters](counters.md) — add health, durability, or fatigue.
- [Materials](materials.md) and [Atmospheres](atmospheres.md) — choose surfaces and light.
- [Outcomes](outcomes.md) — choose what happens.
- [Examples](patterns.md) — build a complete mechanic.
