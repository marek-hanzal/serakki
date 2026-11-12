# Items and Spaces

An **[Item](../glossary.md#item)** is a reusable design. Each copy you place on a [Board](../glossary.md#board) has its own state. A **[Space](../glossary.md#space)** supplies a Board and its starting arrangement.

## Make an Item

1. Open **[Items](../glossary.md#item)**, create an Item, and enter its **Title**.
2. Choose a picture in **Visuals → [Artwork](../glossary.md#artwork)**.
3. Create identities in **Counters**, then use **View initial counters** in **Item** for starting values and limits. Open **[Available](../glossary.md#available)**, **[Condition](../glossary.md#condition)** or **[Visible](../glossary.md#visible)** where a behavior needs a requirement.
4. Use **Behavior** for [Apply](../glossary.md#apply) / [Receive](../glossary.md#receive) rules, [Production](../glossary.md#production) and timers.
5. **Save** before testing.

Create separate Item designs for forms such as **Lever off / Lever on** or **Dry pipe / Wet pipe**. A [Replace Outcome](outcomes.md#change-items) can switch between them.

[Replace](../glossary.md#replace) creates a fresh copy and resets its state. For a picture change that should keep health, work, and [Inventory](../glossary.md#inventory) contents, use [conditional Materials](materials.md#change-appearance-with-a-condition) on one Item instead.

## Put it in a Space

1. Open **[Spaces](../glossary.md#space)** and create or edit a Space.
2. Set its [Board](../glossary.md#board) size.
3. In the Space’s **Board** section, choose **Paint [Item](../glossary.md#item)** and an **Item brush**, then paint the starting cells.
4. **Save** the Space. Open Studio’s **Board**, select that Space, and keep timing on **Default** to try it.

Use Item [Intervals](../glossary.md#interval) to [bring a meadow to life](examples/living-space.md).

## Draw a playable shape

The [Space](../glossary.md#space) [Board](../glossary.md#board)’s tools share one layout:

| Tool | Use it to |
| --- | --- |
| **Move** | Drag an [Item](../glossary.md#item); occupied cells swap when both placements are valid. |
| **Paint Item** | Paint repeated copies with the selected Item brush. Painting an occupied cell replaces its starting placement. |
| **Erase Items** | Clear starting placements. |
| **Disable cells / Enable cells** | Draw the playable outline and holes. |

Disabling a cell keeps its Item visible as a dim guide until Save, which removes placements on disabled cells. Enable the cell again before saving to keep its Item. Shrinking dimensions does not silently discard misplaced starting Items.

The grid fits the available width and height; its tools scroll separately. If the grid moves or changes size while you paint or move an Item, start a new drag to continue. Cells you already painted stay as they are.

In **General**, a preview shows your Space at noon with its chosen [Atmosphere](../glossary.md#atmosphere) and starting Items. While editing, it follows your draft without running the game. Items use their base appearance; guides on disabled cells stay in the Board editor.

> **A picture is not a rule.** A pipe drawn with an inlet on its left still needs a [Pattern](../glossary.md#pattern) that checks the Left cell. Rotating the artwork does not rotate that Pattern.

## Reuse a group

Create shared [Groups](../glossary.md#group) in **Game → Groups**. Open a Group to view its members, then choose **Edit** to rename it or add and remove [Items](../glossary.md#item). An Item’s **Group** section changes only that Item’s own memberships. A [Rule](../glossary.md#rule) or material selector can then accept any member: for example, both **Water source** and **Wet pipe** can belong to **water-fed**.

Items can belong to several Groups. Each Group has a stable identity and an editable name, so renaming it preserves its members and selectors. Empty Groups remain available. Groups select designs; they do not combine placed Items into one object.

[Try the pipe example.](examples/water-pipe.md)

General Item selectors offer **Item**, **Group** and explicit **Any**. Any matches a present Item in the selected population; it does not expand reach or include empty [Pattern](../glossary.md#pattern) cells. [Production](../glossary.md#production) allocates distinct material identities across its [Inputs](../glossary.md#input), including overlapping selectors. Spawn and [Replace](../glossary.md#replace) still choose one exact output Item; [Order](../glossary.md#order) keeps its exact definition namespace; [Counter](../glossary.md#counter) actions use exact [Self](../glossary.md#self).
