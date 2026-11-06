# Apply / Receive

**Apply and Receive author one immediate interaction between the dragged Item and the receiving Item.** It can spend materials, change both participants, and create results without a Production job.

## What a player drop chooses

| Destination | Result |
| --- | --- |
| Empty usable cell | Move the same Item there, preserving its state and work. |
| Occupied cell matching an **Apply** selector on the dragged Item | Use the **first matching binding** in its authored order. |
| No Apply selector matches, but a **Receive** selector on the target matches the incoming Item | Use the first matching Receive rule in authored order. |
| Neither side supplies a binding | Swap the two Items. |

**A selected binding never falls through.** If its requirements, materials, or results fail, the interaction rejects. It does not try another binding, the receiver, or Swap. Dropping an ingredient onto a producer therefore does not automatically feed Production.

**Apply Any shadows every Receive rule on the target.** Any still follows the selected population and never chooses an output definition. Create or replace an Item with its exact definition; Counter queries and Order also retain their exact definition namespace.

## Configure both participants

Edit **Behavior → Apply** to select a target with **Apply to**, or **Behavior → Receive** to select an incoming Item with **Receive from**. Choose a rule from its list or use **Create Apply rule** or **Create Receive rule**. Both selectors offer **Item**, **Group** and **Any**. The rule’s optional **Available** checks its owning Item.

- Open **Dragged action** or **Target action**. Choose **Lines** to author weighted recipes with Inputs, or **Outputs** to run Outcomes in order. Each participant chooses independently. A direct sequence can require an **Available** Condition for that participant.
- **Self** means the actual participant of that branch. In a Hammer-authored Target branch, Self means Foundation.
- The rule owner runs first. Apply runs Dragged then Target. Receive runs Target then Dragged. This order controls material claims and Outcomes.
- Each Line candidate has its own optional **Available** and **Weight**. The Condition belongs to the author and is evaluated for the branch’s actual participant. Ready Inputs and Available filter the list before the weighted choice. A branch with no eligible Line rejects the interaction.
- Removing the last entry reopens the choice of action. To clear an explicitly empty Lines pool, use **Clear empty branch**.
- Save applies edits to the Item. Discard restores its saved rules.

[Build a house with a hammer](examples/hammer-house.md) · [Store a dragged Item inside a chest](inventories.md#put-a-fruit-into-it)

## Materials and atomic results

Each weighted branch must have a complete input plan for its exact material quantities. They cannot share the same material identity, even when one only Reserves it. Counter costs share the available balances. The second branch must use what remains after the first branch’s claims; the engine does not backtrack to choose different material identities.

**The whole interaction commits together:** both input plans, payments, branch Outcomes, nested interactions, and any queued [Orders](orders.md). If a later result cannot fit, earlier changes are undone too.

> **Keep the other branch’s participant available.** If an earlier effect removes, stores, or replaces the Item whose configured branch still needs to run, the complete interaction rejects. Replace always creates a different copy, even for the same definition. Ordinary Board relocation preserves eligibility.

## Which location is used?

Each branch checks requirements around its own captured starting cell. Ordinary Item drops from **either branch** use the captured **Target cell** as their placement anchor, including after the target disappears.

An explicit Global Space, Inventory or Previous destination without coordinates starts nearest-free placement at the actual destination center. Portal Items and their Lines never affect that origin. Arrival alone does not run another Receive. Explicit coordinates, targeting and Random retain their own placement strategies.

Moving an Item earlier in the Outcomes does not move that already captured anchor. [Outcome ordering](outcome-flow.md) explains which facts stay fixed and which changes later results can use.

## Work and repeated attempts

**Apply** needs an idle dragged Item, with no active or queued work. **Receive** can carry a busy Item while preserving its work.

An unchanged rejected attempt keeps the same random choices. A committed interaction advances its surviving owner’s selection for the next interaction. Save/load preserves that history; Replace starts a fresh copy with new history.

Automatic [Move](movement.md) uses these interaction priorities too, but never performs the ordinary player Swap.
