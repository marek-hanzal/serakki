# Apply / Receive

**[Apply](../glossary.md#apply) and [Receive](../glossary.md#receive) author one immediate interaction between the dragged [Item](../glossary.md#item) and the receiving Item.** Each participant can run direct [Outcomes](../glossary.md#outcome) to change [Counters](../glossary.md#counter), replace or transport itself with [Drop](../glossary.md#drop) [Self](../glossary.md#self), create results or [Order](../glossary.md#order) [Production](../glossary.md#production). [Move](../glossary.md#move) Outcomes belong only to Production and [Intervals](../glossary.md#interval).

## What a player drop chooses

| Destination | Result |
| --- | --- |
| Empty usable cell | Move the same [Item](../glossary.md#item) there, preserving its state and work. |
| Occupied cell matching an **[Apply](../glossary.md#apply)** selector on the dragged Item | Use the **first matching binding** in its authored order. |
| No Apply selector matches, but a **[Receive](../glossary.md#receive)** selector on the target matches the incoming Item | Use the first matching Receive rule in authored order. |
| Neither side supplies a binding | Swap the two Items. |

**A selected binding never falls through.** If its requirements or results fail, the interaction rejects. It does not try another binding, the receiver, or Swap. Dropping an ingredient onto a producer therefore does not automatically feed [Production](../glossary.md#production).

**Apply Any shadows every Receive rule on the target.** Any still follows the selected population and never chooses an output definition. Create or replace an Item with its exact definition; [Order](../glossary.md#order) retains an exact definition namespace; [Counter](../glossary.md#counter) actions use each branch’s actual [Self](../glossary.md#self). Own Counters remain available with every selector (Apply Dragged, Receive Target). To read or change the other participant’s Counters, choose an explicit Item selector (Apply Target, Receive Dragged); this includes its [Available](../glossary.md#available) [Conditions](../glossary.md#condition).

## Configure both participants

Edit **Behavior → [Apply](../glossary.md#apply)** to select a target with **Apply to**, or **Behavior → [Receive](../glossary.md#receive)** to select an incoming [Item](../glossary.md#item) with **Receive from**. Choose a rule from its list or use **Create Apply rule** or **Create Receive rule**. Both selectors offer **Item**, **[Group](../glossary.md#group)** and **Any**.

- In **Dragged Item** or **Target Item**, open [Outcomes](../glossary.md#outcome) and choose **[Direct outcomes](../glossary.md#direct-outcomes)**, **[Rolls](../glossary.md#roll-and-chance)** or **[Weighted sets](../glossary.md#weighted-sets)**.
- **[Self](../glossary.md#self)** means the exact participant. A Hammer-authored Target branch uses Foundation as Self.
- Each configured branch can require an **[Available](../glossary.md#available)** [Condition](../glossary.md#condition) on its participant. Failure rejects the complete interaction before either branch changes anything.
- Apply runs Dragged then Target. Receive runs Target then Dragged. Outcomes apply in that order after both plans have been resolved.
- Save applies edits to the Item. Discard restores its saved rules.

[Build a house with a hammer](examples/hammer-house.md) · [Store a dragged Item inside a chest](inventories.md#put-a-fruit-into-it)

## Counter changes and atomic results

To spend a tool's Durability, require **Durability ≥ 1** in its branch's [Available](../glossary.md#available) [Condition](../glossary.md#condition) and add **[Counter](../glossary.md#counter) → [Self](../glossary.md#self) → Durability → −1**. Place this change outside any probabilistic group when a missed roll should still spend a charge.

Both branches and their nested effects commit together. A later blocked placement also rolls back an earlier [Remove](../glossary.md#remove), Counter change or accepted [Order](../glossary.md#order).

> **Keep the other branch’s participant available.** If an earlier effect removes, stores, or replaces the [Item](../glossary.md#item) whose configured branch still needs to run, the complete interaction rejects. [Replace](../glossary.md#replace) always creates a different copy, even for the same definition. Ordinary [Board](../glossary.md#board) relocation preserves eligibility.

## Which location is used?

Each branch checks requirements around its own captured starting cell. Ordinary [Item](../glossary.md#item) drops from **either branch** use the captured **Target cell** as their placement anchor, including after the target disappears.

An explicit Global [Space](../glossary.md#space), [Inventory](../glossary.md#inventory) or Previous destination without coordinates starts nearest-free placement at the actual destination center. Portal Items and their [Lines](../glossary.md#production-recipe) never affect that origin. Arrival alone does not run another [Receive](../glossary.md#receive). Explicit coordinates, targeting and Random retain their own placement strategies.

Moving an Item earlier in the [Outcomes](../glossary.md#outcome) does not move that already captured anchor. [Outcome ordering](outcome-flow.md) explains which facts stay fixed and which changes later results can use.

## Work and repeated attempts

**[Apply](../glossary.md#apply)** and **[Receive](../glossary.md#receive)** both accept busy [Items](../glossary.md#item). A surviving identity keeps its paid work when the interaction moves it or changes its Counters. Remove or Replace discards that work through ordinary [Item cleanup](item-lifecycle.md).

An unchanged rejected attempt keeps the same random choices. A committed interaction advances its surviving owner’s selection for the next interaction. Save/load preserves that history; [Replace](../glossary.md#replace) starts a fresh copy with new history.

Automatic [Move](movement.md) uses these interaction priorities too, but never performs the ordinary player Swap. Its contact can run Apply/Receive, whose branches cannot contain another [Move](../glossary.md#move). Starting movement later through [Production](../glossary.md#production) or an [Interval](../glossary.md#interval) has its own time and rollback boundary.

## While an Item is held

A [held Item](../glossary.md#held-item) stays in its original cell until its drop commits. Rules still see it there, including tool-presence and Pattern checks. Other actions cannot consume it as an ingredient, start or cancel its Production, interact with it, or change it while it is held.

Its paid Job can earn work, but completion waits for release. Its Intervals keep their timing and skip due outputs without catching up afterward. Existing Inventory contents continue independently. Rebuilding its containing room or destroying that room's owner can still destroy the held Item.
