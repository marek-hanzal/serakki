# Rules and Conditions

**Rules check facts. Outcomes make changes.** A Condition connects those checks to a Line, Reaction, or other behavior.

## Build a requirement

1. Open the Item’s **Logic → RuleSets**, use **+**, and name the group.
2. Add Rules. **Every Rule** in that group must pass: this is **AND**.
3. Open **Logic → Conditions**, create a Condition, and add that RuleSet under **Rule groups**.
4. Add alternative RuleSets when **any one** may pass: this is **OR**.
5. Select the Condition where you need it, then **Save** the Item.

Choose **Must not be met** to require the opposite. Use **Hint for true / Hint for false** to explain what the check found to the player.

For a Space, create **RuleSets** and **Conditions** directly in its editor. They belong to that Space; Item requirements are separate.

## Choose the fact

| Rule | Use it to require… |
| --- | --- |
| **Item exists** | A pulled lever or a nearby tool. |
| **Exact item count / Item count range** | A precise number, at least, or at most. |
| **Pattern** | A fixed arrangement in the eight cells around the origin. |
| **Counter Value — Self / Item** | Enough charge, health, or another value. |
| **In stack** | An Item stored beneath an active form. |
| **In Space** | An Item’s action runs in a selected Space, including an Inventory using that design. |
| **Fixed result** | Always or Never. |

## Choose the search area

| Search area | Cells checked |
| --- | --- |
| **Self** | The starting cell. |
| **Close** | The eight surrounding cells. |
| **Near-Close** | One or two cells away, including diagonals. |
| **Near** | The ring exactly two cells away. |
| **Far** | Every other cell in this Space, including nearby cells. |
| **Any** | This entire Space, including the starting cell. |
| **Spaces** | Searchable Spaces and Inventories. Offered for ordinary Item-query Rules. |

Rule searches can include held materials. [Material inputs](inputs.md) instead need available Board Items. Counter targets do not offer Spaces. Pattern directions stay fixed when artwork rotates. Space logic has no Self Counter or In stack check; it already knows its own Space.

**In Space** checks the action’s physical room against a selected Space design, independently of the player’s view. Use it to [make a workbench work only in a workshop](examples/workshop-only.md). It does not check the room’s Atmosphere.

## Light and color

- **Illumination** checks how much ambient and local light reaches the action’s cell. Set a minimum, maximum, or both: **0** is darkness; a minimum of **0.1** can require working light.
- **Light color** checks the combined incident light there. Choose **Color / HEX** and **Tolerance (color points)**. Start with **15** points for a small difference; use the preview to see accepted colors.

> **Light color reads lighting, not picture pixels.** A blue picture does not supply blue light by itself. Enable the lamp’s **Visuals → Lighting → Emit light** and choose blue. Add Illumination if the light must also be bright enough.

## Time

| Rule | Choose it for |
| --- | --- |
| **Time of day range** | Explicit hours, such as **22:00–06:00** across midnight. Both ends are included. |
| **Time fact** | **Day, Night, Dawn, Dusk, Noon, Midnight** from a selected Atmosphere’s Timing. Fixed and Off do not supply these facts. |

Time fact follows the chosen Atmosphere’s calendar, wherever the action runs. To require the actual local lighting, use Illumination alongside it.
