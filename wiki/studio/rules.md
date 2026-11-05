# Rules and Conditions

**Rules check facts. Outcomes make changes.** A Condition connects those checks to Production, a weighted Line reference, a Reaction, or other behavior.

## Build a requirement

1. Open a Condition where it is used, such as a Production’s or weighted Line reference’s **Available**. Choose **Create condition** and name it.
2. Open **View rule groups**, choose **Create rule group**, and name one alternative.
3. Open **View rules** and choose **Create rule**. With **This group… → Must be met**, **every Rule** must pass: this is **AND**.
4. Add more groups when **any one complete alternative** may pass: this is **OR**.
5. The new Condition is already assigned to that field. **Save** the Item.

Choose **Must not be met** to require the opposite. Use the optional **Hint** to explain why this requirement blocks progress.

Space fields use the same panel flow. Conditions stay in the owning Item or Space’s central registry; editing a Condition updates every place that uses it. Each Condition owns its groups; there is no standalone RuleSet catalogue. Duplicating copies the whole group and its hints. Editing one Condition leaves other Conditions independent.

## Negate a group

**This group… → Must not be met** reverses the result after all its Rules combine. For **Warm and dry**, it accepts **cold OR wet**. At least one check must fail; both may fail. An individual Rule's own negation is applied first.

| Warm Rule passes | Dry Rule passes | Must be met | Must not be met |
| --- | --- | --- | --- |
| Yes | Yes | Yes | No |
| Yes | No | No | Yes |
| No | Yes | No | Yes |
| No | No | No | Yes |

Group NOT means `NOT (A AND B)`, equivalent to `(NOT A) OR (NOT B)`. Negating each Rule inside an ordinary group means `(NOT A) AND (NOT B)`, which requires both to fail. The selected blocking Rule keeps its single authored Hint through either negation.

## Choose the fact

| Rule | Use it to require… |
| --- | --- |
| **Item exists** | A pulled lever or a nearby tool. |
| **Exact item count / Item count range** | A precise number, at least, or at most. |
| **Pattern** | A fixed arrangement in the eight cells around the origin. |
| **Counter Value — Self / Item** | Enough charge, health, or another value. |
| **In Space** | An Item’s action runs in a selected Space, including an Inventory using that design. |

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

Rule searches can include held materials. [Material inputs](inputs.md) instead need available Board Items. Counter targets do not offer Spaces. Pattern directions stay fixed when artwork rotates. Space logic has no Self Counter; it already knows its own Space.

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
