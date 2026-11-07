# Rules and Conditions

**Rules check facts. Outcomes make changes.** A Condition connects those checks to Production, a weighted Line, a Reaction, or other behavior.

## Build a requirement

1. Open a field such as a Production’s **Available**, then click **Set up rules**.
2. Choose a Rule type in the panel and set up the fact to check. One Rule is enough.
3. Add more Rules as needed. Click **AND** or **OR** between members to set how that group combines.
4. Use the right square to indent a row. Indent the next adjacent row to put it into the same group. Use the left square to take a row back out one level.
5. Save the Item or Space. The field already selects the new Condition.

Conditions stay in their owning Item or Space. Editing a shared Condition updates every place that selects it.

## Negate a rule or group

Click **NOT** on a Rule to require the opposite. Click **NOT** on a group to reverse its combined result. For **Warm and dry**, this accepts **cold OR wet**. Negating the individual Rules would require both cold and wet.

Use the optional **Hint** on a Rule to explain why it blocks progress. If the Condition fails, the first applicable blocking hint follows the authored order.

## Choose the fact

| Rule | Use it to require… |
| --- | --- |
| **Item exists** | A pulled lever or a nearby tool. |
| **Exact item count / Item count range** | A precise number, at least, or at most. |
| **Pattern** | A fixed arrangement in the eight cells around the origin. |
| **Counter Value — Self** | Check charge, health, or another Counter on the Item running this action. |
| **In Space** | An Item’s action runs in a selected Space, including an Inventory using that design. |
| **Atmosphere point** | A named point is fully established in the physical room or a selected global Space. |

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

Rule searches count ordinary living Board Items, including busy tools. [Material inputs](inputs.md) instead select eligible consumable Board Items; separate material inputs cannot share an identity. Counter targets do not offer Spaces. Pattern directions stay fixed when artwork rotates. Space logic has no Self Counter; it already knows its own Space.

**In Space** checks the action’s physical room against a selected Space design, independently of the player’s view. Use it to [make a workbench work only in a workshop](examples/workshop-only.md). It does not check the room’s Atmosphere.

## Light and color

- **Illumination** checks how much ambient and local light reaches the action’s cell. Set a minimum, maximum, or both: **0** is darkness; a minimum of **0.1** can require working light.
- **Light color** checks the combined incident light there. Choose **Color / HEX** and **Tolerance (color points)**. Start with **15** points for a small difference; use the preview to see accepted colors.

> **Light color reads lighting, not picture pixels.** A blue picture does not supply blue light by itself. Enable the lamp’s **Visuals → Lighting → Emit light** and choose blue. Add Illumination if the light must also be bright enough.

## Time

**Time of day range** checks the shared world clock. Set **22:00–06:00** for an overnight window. Both ends are included. Use **Illumination** to check the light reaching the action’s cell.

**Atmosphere point** checks a named point in the selected Atmosphere. Choose **Physical origin** for the room where the action runs, including an Inventory, or **Named Space** to check its global instance. With multiple points, each is active from its time until the next blend starts. A single point is active all day. The Rule is false during an incoming blend, during a transition between Atmospheres, or before the selected global Space is initialized.
