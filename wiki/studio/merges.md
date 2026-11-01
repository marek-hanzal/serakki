# Manual drops and Merges

**A Merge is one immediate interaction between the dragged Item and the receiving Item.** It can spend materials, change both participants, and create results without a Production job.

## What a player drop chooses

| Destination | Result |
| --- | --- |
| Empty usable cell | Move the same Item there, preserving its state and work. |
| Occupied cell matching a dragged Item’s **When dragged** binding | Use the **first matching binding** in its authored order. |
| No dragged binding matches, but the receiver has **When receiving** | Use that receiver binding. |
| Neither side supplies a binding | Swap the two Items. |

**A selected binding never falls through.** If its requirements, materials, or results fail, the interaction rejects. It does not try another binding, the receiver, or Swap. Dropping an ingredient onto a producer therefore does not automatically feed Production.

## Configure both participants

Open **Item → Behavior → Merges**. Choose **Interaction owner**, the **Merge with** selector for a dragged binding, and **Run first**. Configure either **Dragged Item** or **Target Item** branch with weighted Lines.

- Both branches select Lines defined on the Item that authors this binding.
- **Self** means the actual participant of that branch. In a Hammer-authored Target branch, it means Foundation, not Hammer.
- **Run first** controls material claims and the order in which branch results apply.
- An **unconfigured** branch runs no Line of its own. A configured branch with no eligible Line rejects the Merge; use **Clear branch** to remove it.
- When several Lines are eligible, Weight chooses one. A blocked result does not reroll another Line.

[Build a house with a hammer](examples/hammer-house.md) · [Store a dragged Item inside a chest](inventories.md#put-a-fruit-into-it)

## Materials and atomic results

Both branches must have a complete input plan. They cannot share the same material identity, even when one only Reserves it. Counter costs share the available balances. The first branch’s optional material quantity can leave too little for the second; the engine does not backtrack or reduce it automatically.

**The whole Merge commits together:** both input plans, payments, branch Outcomes, nested interactions, and any queued [Orders](orders.md). If a later result cannot fit, earlier changes are undone too.

> **Keep the other branch’s participant available.** If an earlier effect removes, stores, or replaces the Item whose configured branch still needs to run, the complete Merge rejects. Replace always creates a different copy, even for the same definition. Ordinary Board relocation preserves eligibility.

## Which location is used?

Each branch checks requirements around its own captured starting cell. Ordinary Item drops from **either branch** use the captured **Target cell** as their placement anchor, including after the target disappears.

Moving an Item earlier in the Outcomes does not move that already captured anchor. [Outcome ordering](outcome-flow.md) explains which facts stay fixed and which changes later results can use.

## Work and repeated attempts

A source-owned **When dragged** Merge needs an idle dragged Item, with no active or queued work. Receiver-owned transport can carry a busy Item while preserving its work.

An unchanged rejected attempt keeps the same random choices. A committed Merge advances its surviving owner’s selection for the next interaction. Save/load preserves that history; Replace starts a fresh copy with new history.

Automatic [Move](movement.md) uses these Merge priorities too, but never performs the ordinary player Swap.
