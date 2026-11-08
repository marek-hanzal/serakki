# A workbench works only in the workshop

Let the player move a workbench, but allow its crafting action only in a **Workshop** [Space](../../glossary.md#space).

## Set it up

1. Create **Workshop** and **Clearing** [Spaces](../../glossary.md#space). Give a **Workbench** [Item](../../glossary.md#item) a working [crafting Production](../inputs.md#cook-fish-with-a-reusable-pan).
2. On Workbench’s crafting **[Production](../../glossary.md#production)**, open **[Available](../../glossary.md#available) → Set up rules → In Space** and select **Workshop**. Add a Hint such as **Move this workbench into the workshop.**
3. Save the Workbench. The crafting Production now uses that [Rule](../../glossary.md#rule).

## Try it

Put a workbench and its required ingredients in each [Space](../../glossary.md#space). In Workshop, the action is available; in Clearing, its requirement fails and the hint explains why.

The [Rule](../../glossary.md#rule) checks **where this action runs**, not which room the player is viewing. Any instance made from the Workshop design matches, including an [Inventory](../../glossary.md#inventory) using that Space.

> **Use [Available](../../glossary.md#available) for permission.** [Production](../../glossary.md#production) **[Visible](../../glossary.md#visible)** controls whether the action is visible. Keeping it visible but unavailable lets the player discover the requirement.

Swap the selected Space for other mechanics: a furnace that works only in a forge, a plant harvested only in a greenhouse, or a machine that runs inside a particular Inventory layout.

[Rules and Conditions](../rules.md) · [Inventories and travel](../inventories.md)
