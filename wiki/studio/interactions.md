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

Open **Item → Behavior → Apply** to select a target with **Apply to**, or **Item → Behavior → Receive** to select an incoming Item with **Receive from**. Each page has its own collection, details and Edit view; new rules take the page’s direction. Both selectors offer **Item**, **Group** and explicit **Any**. Use optional **Available** on the interaction to gate the whole selected rule against its owning Item: the dragged Item for Apply, or the target Item for Receive. A failed Condition rejects that selected rule without falling through. Under **Lines**, select **Dragged Item** or **Target Item** and use **+** to add a weighted reference to a local Line.

- Both branches select Lines defined on the Item that authors this binding.
- **Self** means the actual participant of that branch. In a Hammer-authored Target branch, it means Foundation, not Hammer.
- The rule owner runs first: **Apply → Dragged Item, then Target Item**; **Receive → Target Item, then Dragged Item**. This fixed order controls material claims and branch results.
- A reference’s trash removes only that reference, keeping the local Line definition. Removing the last reference turns off that participant’s branch; the other participant’s Lines stay unchanged.
- An **unconfigured** participant runs no Line of its own. To turn off a configured branch, remove its Line references.
- Editing or disabling Apply keeps Receive unchanged, and vice versa. Save keeps the changes; Discard restores the saved rules.
- Each reference owns optional **Available** and **Weight**. Available is checked for that branch’s actual participant; unset means no extra Condition. Ready Inputs and Available filter candidates before Weight chooses one. No eligible candidate rejects the configured branch, and a blocked result does not reroll another Line.

[Build a house with a hammer](examples/hammer-house.md) · [Store a dragged Item inside a chest](inventories.md#put-a-fruit-into-it)

## Materials and atomic results

Both branches must have a complete input plan for their exact material quantities. They cannot share the same material identity, even when one only Reserves it. Counter costs share the available balances. The second branch must use what remains after the first branch’s claims; the engine does not backtrack to choose different material identities.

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
