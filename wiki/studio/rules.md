# Rules and Conditions

**[Rules](../glossary.md#rule) check facts. [Outcomes](../glossary.md#outcome) make changes.** A [Condition](../glossary.md#condition) connects those checks to [Production](../glossary.md#production), an [Interval](../glossary.md#interval), or other behavior.

## Build a requirement

1. Open a field such as a [Production](../glossary.md#production)’s **[Available](../glossary.md#available)**, then click **Set up rules**.
2. Choose a [Rule](../glossary.md#rule) type in the panel and set up the fact to check. One Rule is enough.
3. Add more Rules as needed. Click **AND** or **OR** between members to set how that group combines.
4. Use the right square to indent a row. Indent the next adjacent row to put it into the same group. Use the left square to take a row back out one level.
5. Save the [Item](../glossary.md#item). The field already selects the new [Condition](../glossary.md#condition).

Conditions stay in their owning Item. Editing a shared Condition updates every place that selects it.

## Negate a rule or group

Click **NOT** on a [Rule](../glossary.md#rule) to require the opposite. Click **NOT** on a group to reverse its combined result. For **Warm and dry**, this accepts **cold OR wet**. Negating the individual Rules would require both cold and wet.

Use the optional **Hint** on a Rule to explain why it blocks progress. If the [Condition](../glossary.md#condition) fails, the first applicable blocking hint follows the authored order.

## Choose the fact

| [Rule](../glossary.md#rule) | Use it to require… |
| --- | --- |
| **[Item](../glossary.md#item) exists** | A pulled lever or a nearby tool. |
| **Exact item count / Item count range** | A precise number, at least, or at most. |
| **[Pattern](../glossary.md#pattern)** | A fixed arrangement in the eight cells around the origin. |
| **[Counter Value — Self](../glossary.md#counter)** | Check a Counter value; every numeric Counter read in the complete Condition requires its presence before AND/OR/NOT. |
| **Has Counter — Self** | Check presence of a catalogue Counter on the actual participant; NOT tests absence. |
| **In [Space](../glossary.md#space)** | An Item’s action runs in a selected Space, including an [Inventory](../glossary.md#inventory) using that design. |
| **[Atmosphere](../glossary.md#atmosphere)** | An Atmosphere is active in the physical room or a selected global Space, optionally during a named [daily phase](../glossary.md#atmosphere-phase). |

In a **Pattern**, click a neighbor and choose **Item** for a specific Item or Group, **Anything** for any occupant, or **Nothing** for an empty cell. **Ignore cell** clears that requirement. Set at least one neighbor.

## Choose the search area

| [Search area](../glossary.md#search-area) | Cells checked |
| --- | --- |
| **Self** | The starting cell. |
| **Close** | The eight surrounding cells. |
| **Near-Close** | One or two cells away, including diagonals. |
| **Near** | The ring exactly two cells away. |
| **Far** | Every other cell in this [Space](../glossary.md#space), including nearby cells. |
| **Any** | This entire Space, including the starting cell. |
| **Spaces** | Searchable Spaces and [Inventories](../glossary.md#inventory). Offered for ordinary [Item](../glossary.md#item)-query [Rules](../glossary.md#rule). |

Rule searches count ordinary living [Board](../glossary.md#board) Items, including busy tools. [Material inputs](inputs.md) select eligible consumable Board Items; separate material inputs cannot share an identity. [Counter](../glossary.md#counter) Rules read the action's exact Self. [Pattern](../glossary.md#pattern) directions stay fixed when artwork rotates.

**In Space** checks the action’s physical room against a selected Space design, independently of the player’s view. Use it to [make a workbench work only in a workshop](examples/workshop-only.md). It does not check the room’s [Atmosphere](../glossary.md#atmosphere).

## Active light sources

To require a working lamp, use **[Item](../glossary.md#item) exists** with its lit Item state or a [Group](../glossary.md#group) of lit lamps, and choose the intended reach. A lamp’s **Visuals → Lighting → Emit light** controls its appearance; Rules do not compare the amount of light reaching a cell. For outdoor requirements, use Atmosphere, its daily phase or world time. [Try a mine puzzle with a lamp and Pattern.](examples/mine-lantern.md)

## Time

**[Time of day range](../glossary.md#game-time)** checks the shared world clock. Set **22:00–06:00** for an overnight window. The window opens at 22:00 and closes at 06:00. Use **00:00** as the end to close it at midnight. Equal endpoints give an empty window. Use an Atmosphere and optional daily phase for an outdoor environment requirement.

**[Atmosphere](../glossary.md#atmosphere)** checks the selected Atmosphere. Leave or clear **Phase** for **Atmosphere only**, including an Atmosphere with no [phases](../glossary.md#atmosphere-phase). Select a phase to check its daily phase: from its time until the next phase, including visual daily blends and wrapping midnight. A single phase is active all day. Choose **Physical origin** for the room where the action runs, including an [Inventory](../glossary.md#inventory), or **Named [Space](../glossary.md#space)** for its global instance. An Atmosphere change makes its target active immediately for either form, even during a visual [transition](../glossary.md#transition). The Rule is false before the selected global Space is initialized.
