# Apply / Receive

**Apply and Receive author one immediate interaction between the dragged Item and the receiving Item.** Each participant can run direct Outcomes to change Counters, replace or transport itself with Drop Self, create results or Order Production. Move Outcomes belong only to Production and Intervals.

## What a player drop chooses

| Destination | Result |
| --- | --- |
| Empty usable cell | Move the same Item there, preserving its state and work. |
| Occupied cell matching an **Apply** selector on the dragged Item | Use the **first matching binding** in its authored order. |
| No Apply selector matches, but a **Receive** selector on the target matches the incoming Item | Use the first matching Receive rule in authored order. |
| Neither side supplies a binding | Swap the two Items. |

**A selected binding never falls through.** If its requirements or results fail, the interaction rejects. It does not try another binding, the receiver, or Swap. Dropping an ingredient onto a producer therefore does not automatically feed Production.

**Apply Any shadows every Receive rule on the target.** Any still follows the selected population and never chooses an output definition. Create or replace an Item with its exact definition; Order retains an exact definition namespace; Counter actions use each branch’s actual Self. Own Counters remain available with every selector (Apply Dragged, Receive Target). To read or change the other participant’s Counters, choose an explicit Item selector (Apply Target, Receive Dragged); this includes its Available Conditions.

## Configure both participants

Edit **Behavior → Apply** to select a target with **Apply to**, or **Behavior → Receive** to select an incoming Item with **Receive from**. Choose a rule from its list or use **Create Apply rule** or **Create Receive rule**. Both selectors offer **Item**, **Group** and **Any**.

- In **Dragged Item** or **Target Item**, open Outcomes and choose **Direct outcomes**, **Rolls** or **Weighted sets**.
- **Self** means the exact participant. A Hammer-authored Target branch uses Foundation as Self.
- Each configured branch can require an **Available** Condition on its participant. Failure rejects the complete interaction before either branch changes anything.
- Apply runs Dragged then Target. Receive runs Target then Dragged. Outcomes apply in that order after both plans have been resolved.
- Save applies edits to the Item. Discard restores its saved rules.

[Build a house with a hammer](examples/hammer-house.md) · [Store a dragged Item inside a chest](inventories.md#put-a-fruit-into-it)

## Counter changes and atomic results

To spend a tool's Durability, require **Durability ≥ 1** in its branch's Available Condition and add **Counter → Self → Durability → −1**. Place this change outside any probabilistic group when a missed roll should still spend a charge.

Both branches and their nested effects commit together. A later blocked placement also rolls back an earlier Remove, Counter change or accepted Order.

> **Keep the other branch’s participant available.** If an earlier effect removes, stores, or replaces the Item whose configured branch still needs to run, the complete interaction rejects. Replace always creates a different copy, even for the same definition. Ordinary Board relocation preserves eligibility.

## Which location is used?

Each branch checks requirements around its own captured starting cell. Ordinary Item drops from **either branch** use the captured **Target cell** as their placement anchor, including after the target disappears.

An explicit Global Space, Inventory or Previous destination without coordinates starts nearest-free placement at the actual destination center. Portal Items and their Lines never affect that origin. Arrival alone does not run another Receive. Explicit coordinates, targeting and Random retain their own placement strategies.

Moving an Item earlier in the Outcomes does not move that already captured anchor. [Outcome ordering](outcome-flow.md) explains which facts stay fixed and which changes later results can use.

## Work and repeated attempts

**Apply** needs an idle dragged Item, with no active work. **Receive** can carry a busy Item while preserving its work.

An unchanged rejected attempt keeps the same random choices. A committed interaction advances its surviving owner’s selection for the next interaction. Save/load preserves that history; Replace starts a fresh copy with new history.

Automatic [Move](movement.md) uses these interaction priorities too, but never performs the ordinary player Swap. Its contact can run Apply/Receive, whose branches cannot contain another Move. Starting movement later through Production or an Interval has its own time and rollback boundary.
