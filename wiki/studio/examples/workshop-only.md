# A workbench works only in the workshop

Let the player move a workbench, but allow its crafting action only in a **Workshop** Space.

## Set it up

1. Create **Workshop** and **Clearing** Spaces. Give a **Workbench** Item a working [crafting Line and Production binding](../inputs.md#cook-fish-with-a-reusable-pan).
2. On Workbench, open **Logic → RuleSets**. Add **In the workshop** with an **In Space** Rule and select **Workshop**. Add a false hint such as **Move this workbench into the workshop.**
3. In **Logic → Conditions**, create **In the workshop** and select that RuleSet under **Rule groups**.
4. On the crafting **Line**, set **Enable → In the workshop** and leave **Disable → Never**. Save.

## Try it

Put a workbench and its required ingredients in each Space. In Workshop, the action is available; in Clearing, its requirement fails and the hint explains why.

The Rule checks **where this action runs**, not which room the player is viewing. Any instance made from the Workshop design matches, including an Inventory using that Space.

> **Use Enable for permission.** Production **Show / Hide** controls whether the action is visible. Keeping it visible but unavailable lets the player discover the requirement.

Swap the selected Space for other mechanics: a furnace that works only in a forge, a plant harvested only in a greenhouse, or a machine that runs inside a particular Inventory layout.

[Rules and Conditions](../rules.md) · [Inventories and travel](../inventories.md)
